import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildAvailableMonths,
  formatCompanyId,
  formatMoney,
  getSystemMonthInfo
} from '../data/initialDataset';
import type { LedgerBlock, ReportFormat, Worker } from '../types/ledger';
import {
  exportReportVouchersPdf,
  generateMonthEndReport,
  normalizeBlockIsoDate
} from '../utils/reportGenerator';

function getMonthDateBounds(monthKey: string): { min: string; max: string } | null {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    min: `${m[1]}-${m[2]}-01`,
    max: `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`
  };
}

function formatShortDisplayDate(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

interface ReportModalProps {
  isOpen: boolean;
  workers: Worker[];
  blocks: LedgerBlock[];
  companies: string[];
  initialCompany: string;
  activeWorkerId?: string;
  onClose: () => void;
  onSelectWorker: (workerId: string) => void;
  onGenerated: (files: string[], format: ReportFormat) => void;
  onVouchersGenerated?: (fileName: string, count: number) => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  workers,
  blocks,
  companies,
  initialCompany,
  activeWorkerId,
  onClose,
  onSelectWorker,
  onGenerated,
  onVouchersGenerated
}) => {
  const availableMonths = useMemo(() => buildAvailableMonths(blocks), [blocks]);
  const initialMonthKey = useMemo(() => getSystemMonthInfo().monthKey, []);
  const [selectedMonth, setSelectedMonth] = useState<string>(initialMonthKey);
  const [fromDate, setFromDate] = useState<string>(() => getMonthDateBounds(initialMonthKey)?.min ?? '');
  const [toDate, setToDate] = useState<string>(() => getMonthDateBounds(initialMonthKey)?.max ?? '');
  const [selectedCompany, setSelectedCompany] = useState<string>(initialCompany || 'ALL');
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [empPickerOpen, setEmpPickerOpen] = useState<boolean>(false);
  const [empSearchQuery, setEmpSearchQuery] = useState<string>('');
  const [pickerActiveIdx, setPickerActiveIdx] = useState<number>(0);
  const [format, setFormat] = useState<ReportFormat>('BOTH');
  const [voucherNotice, setVoucherNotice] = useState<string>('');

  const empPickerRef = useRef<HTMLDivElement>(null);
  const empTriggerRef = useRef<HTMLButtonElement>(null);
  const empSearchRef = useRef<HTMLInputElement>(null);
  const pickerItemRefs = useRef<Array<HTMLLabelElement | null>>([]);

  const monthBounds = useMemo(() => getMonthDateBounds(selectedMonth), [selectedMonth]);

  const handleMonthChange = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    setVoucherNotice('');
    const bounds = getMonthDateBounds(nextMonth);
    if (bounds) {
      setFromDate(bounds.min);
      setToDate(bounds.max);
    } else {
      setFromDate('');
      setToDate('');
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSelectedCompany(initialCompany || 'ALL');
      setVoucherNotice('');
      setEmpPickerOpen(false);
      setEmpSearchQuery('');
    }
  }, [isOpen, initialCompany]);

  useEffect(() => {
    setSelectedWorkerIds((prev) => {
      const validIds = new Set(workers.map((w) => w.id));
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [workers]);

  useEffect(() => {
    if (!empPickerOpen) return;
    setPickerActiveIdx(0);
    setTimeout(() => empSearchRef.current?.focus(), 0);
    const handleOutside = (e: MouseEvent) => {
      if (empPickerRef.current && !empPickerRef.current.contains(e.target as Node)) {
        setEmpPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [empPickerOpen]);

  useEffect(() => {
    if (!empPickerOpen) return;
    const el = pickerItemRefs.current[pickerActiveIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [pickerActiveIdx, empPickerOpen]);

  const companyWorkers = useMemo(() => {
    const list =
      selectedCompany === 'ALL'
        ? workers
        : workers.filter((w) => w.company === selectedCompany);
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [workers, selectedCompany]);

  const selectedWorkerIdSet = useMemo(() => new Set(selectedWorkerIds), [selectedWorkerIds]);

  const selectedWorkers = useMemo(
    () =>
      selectedWorkerIds
        .map((id) => workers.find((w) => w.id === id))
        .filter((w): w is Worker => Boolean(w)),
    [workers, selectedWorkerIds]
  );

  const singleSelectedWorker = selectedWorkers.length === 1 ? selectedWorkers[0] : undefined;

  const matchingPickerWorkers = useMemo(() => {
    const q = empSearchQuery.trim().toLowerCase();
    if (!q) return companyWorkers;
    return companyWorkers.filter((w) => {
      const cid = formatCompanyId(w.company, w.refNo, w.companyId).toLowerCase();
      return (
        w.name.toLowerCase().includes(q) ||
        cid.includes(q) ||
        w.company.toLowerCase().includes(q) ||
        String(w.refNo).includes(q)
      );
    });
  }, [companyWorkers, empSearchQuery]);

  const closeEmpPicker = (restoreFocus = true) => {
    setEmpPickerOpen(false);
    if (restoreFocus) {
      setTimeout(() => empTriggerRef.current?.focus(), 0);
    }
  };

  const toggleWorkerSelection = (workerId: string) => {
    setVoucherNotice('');
    setSelectedWorkerIds((prev) =>
      prev.includes(workerId) ? prev.filter((id) => id !== workerId) : [...prev, workerId]
    );
  };

  const handleSelectFiltered = () => {
    setVoucherNotice('');
    setSelectedWorkerIds((prev) => {
      const merged = new Set(prev);
      for (const w of matchingPickerWorkers) {
        merged.add(w.id);
      }
      return Array.from(merged);
    });
  };

  const activeWorkerObj = useMemo(
    () => (activeWorkerId ? workers.find((w) => w.id === activeWorkerId) : undefined),
    [workers, activeWorkerId]
  );

  const preview = useMemo(() => {
    const scopeWorkers =
      selectedWorkers.length > 0
        ? selectedWorkers
        : selectedCompany === 'ALL'
          ? workers
          : workers.filter((w) => w.company === selectedCompany);
    const workerIds = new Set(scopeWorkers.map((w) => w.id));

    const hasDateBounds = Boolean(fromDate || toDate);
    const scopeBlocks = blocks.filter((b) => {
      if (!workerIds.has(b.workerId)) return false;
      if (selectedMonth !== 'ALL' && b.monthKey !== selectedMonth) return false;
      if (hasDateBounds) {
        const iso = normalizeBlockIsoDate(b);
        if (!iso) return false;
        if (fromDate && iso < fromDate) return false;
        if (toDate && iso > toDate) return false;
      }
      return true;
    });

    const compList = Array.from(new Set(scopeWorkers.map((w) => w.company)));
    const companySummary = compList.map((comp) => {
      const cw = scopeWorkers.filter((w) => w.company === comp);
      const cb = scopeBlocks.filter((b) => b.company === comp);
      const paid = cb.reduce((s, b) => s + b.amount + b.interest, 0);
      const rec = cb.reduce((s, b) => s + b.recovered, 0);
      const due = Math.max(0, paid - rec);
      const pct = paid > 0 ? ((rec / paid) * 100).toFixed(1) : '100.0';
      return { company: comp, workers: cw.length, entries: cb.length, paid, rec, due, pct };
    });

    const totalPaid = companySummary.reduce((s, c) => s + c.paid, 0);
    const totalRec = companySummary.reduce((s, c) => s + c.rec, 0);
    const totalDue = Math.max(0, totalPaid - totalRec);

    const byWorker = new Map<string, { paid: number; rec: number; count: number }>();
    for (const b of scopeBlocks) {
      const cur = byWorker.get(b.workerId) ?? { paid: 0, rec: 0, count: 0 };
      cur.paid += b.amount + b.interest;
      cur.rec += b.recovered;
      cur.count += 1;
      byWorker.set(b.workerId, cur);
    }

    const topOutstanding = scopeWorkers
      .map((w) => {
        const st = byWorker.get(w.id) ?? { paid: 0, rec: 0, count: 0 };
        const due = Math.max(0, st.paid - st.rec);
        return { ...w, ...st, due };
      })
      .filter((w) => (selectedWorkers.length > 0 ? true : w.due > 0))
      .sort((a, b) => b.due - a.due);

    const displayedOutstanding =
      selectedWorkers.length > 0 ? topOutstanding : topOutstanding.slice(0, 15);

    return {
      companySummary,
      scopeBlocks,
      totalWorkers: scopeWorkers.length,
      totalEntries: scopeBlocks.length,
      totalPaid,
      totalRec,
      totalDue,
      topOutstanding: displayedOutstanding
    };
  }, [workers, blocks, selectedCompany, selectedMonth, fromDate, toDate, selectedWorkers]);

  if (!isOpen) return null;

  const isCustomDayRange = Boolean(
    (fromDate || toDate) &&
      (!monthBounds || (fromDate && fromDate !== monthBounds.min) || (toDate && toDate !== monthBounds.max))
  );

  const handleGenerate = () => {
    const files = generateMonthEndReport({
      monthKey: selectedMonth,
      fromDate,
      toDate,
      company: selectedCompany,
      workerIds: selectedWorkerIds,
      format,
      workers,
      blocks
    });
    onGenerated(files, format);
    onClose();
  };

  const handleDownloadVouchers = () => {
    const res = exportReportVouchersPdf({
      monthKey: selectedMonth,
      fromDate,
      toDate,
      company: selectedCompany,
      workerIds: selectedWorkerIds,
      workers,
      blocks
    });
    if (!res) {
      setVoucherNotice('No advance entries found in this filter to generate vouchers.');
      return;
    }
    setVoucherNotice(
      `Downloaded ${res.count} Advance Voucher${res.count === 1 ? '' : 's'} PDF (2 per page).`
    );
    onVouchersGenerated?.(res.fileName, res.count);
  };

  const titleScopeText = singleSelectedWorker
    ? `${singleSelectedWorker.name} • ${formatCompanyId(singleSelectedWorker.company, singleSelectedWorker.refNo, singleSelectedWorker.companyId)}`
    : selectedWorkers.length > 1
      ? `${selectedWorkers.length} Selected Employees`
      : selectedCompany === 'ALL'
        ? 'All Companies'
        : selectedCompany;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div className="bevel-out w-full max-w-4xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="saral-titlebar">
          <span>Generate Advance Report ({titleScopeText})</span>
          <button
            type="button"
            onClick={onClose}
            className="win-mini-btn text-black w-5 h-4"
          >
            ✕
          </button>
        </div>

        <div className="p-3 space-y-3 bg-[#d4d0c8]">
          {/* Selection Controls */}
          <fieldset className="saral-group space-y-2">
            <legend>Report Period, Company / Employee Filter &amp; Output Format</legend>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold mb-0.5">Month-End Period:</label>
                <select
                  value={selectedMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="win-select w-full"
                >
                  <option value="ALL">All Months</option>
                  {availableMonths.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label} (Month-End)
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold mb-0.5">Company:</label>
                <select
                  value={selectedCompany}
                  onChange={(e) => {
                    const nextComp = e.target.value;
                    setSelectedCompany(nextComp);
                    setVoucherNotice('');
                    if (nextComp !== 'ALL') {
                      setSelectedWorkerIds((prev) =>
                        prev.filter((id) => {
                          const w = workers.find((item) => item.id === id);
                          return w && w.company === nextComp;
                        })
                      );
                    }
                  }}
                  className="win-select w-full"
                >
                  <option value="ALL">ALL ({workers.length})</option>
                  {companies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4 relative" ref={empPickerRef}>
                <div className="flex items-center justify-between mb-0.5 gap-1">
                  <label className="block text-[11px] font-bold whitespace-nowrap">
                    Employee Name:
                  </label>
                  {activeWorkerObj && !selectedWorkerIdSet.has(activeWorkerObj.id) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWorkerIds((prev) =>
                          prev.includes(activeWorkerObj.id)
                            ? prev
                            : [...prev, activeWorkerObj.id]
                        );
                        if (
                          selectedCompany !== 'ALL' &&
                          selectedCompany !== activeWorkerObj.company
                        ) {
                          setSelectedCompany('ALL');
                        }
                        setVoucherNotice('');
                      }}
                      className="text-[10px] font-bold text-[#0a246a] underline cursor-pointer truncate"
                    >
                      + Current ({activeWorkerObj.name})
                    </button>
                  )}
                </div>

                <button
                  ref={empTriggerRef}
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={empPickerOpen}
                  onClick={() => setEmpPickerOpen((v) => !v)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'ArrowDown' ||
                      e.key === 'ArrowUp' ||
                      e.key === 'Enter' ||
                      e.key === ' '
                    ) {
                      e.preventDefault();
                      setEmpPickerOpen(true);
                    }
                  }}
                  className="bevel-in w-full h-[22px] bg-white px-1.5 flex items-center justify-between gap-1 text-[11px] text-left cursor-pointer"
                >
                  <span className="truncate font-semibold text-black">
                    {singleSelectedWorker
                      ? `${singleSelectedWorker.name} (${formatCompanyId(singleSelectedWorker.company, singleSelectedWorker.refNo, singleSelectedWorker.companyId)})`
                      : selectedWorkers.length > 1
                        ? `${selectedWorkers.length} Selected Employees`
                        : `ALL Employees (${companyWorkers.length})`}
                  </span>
                  <span className="win-mini-btn h-[18px] min-w-[18px] px-1 text-[9px] leading-none shrink-0">
                    ▼
                  </span>
                </button>

                {empPickerOpen && (
                  <div
                    className="bevel-out absolute left-0 right-0 top-full mt-0.5 z-50 shadow-xl bg-[#d4d0c8]"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        closeEmpPicker(true);
                        return;
                      }
                      if (e.key === 'Tab') {
                        const container = e.currentTarget;
                        setTimeout(() => {
                          if (!container.contains(document.activeElement)) {
                            setEmpPickerOpen(false);
                          }
                        }, 0);
                      }
                    }}
                  >
                    <div className="p-1.5 border-b border-[#808080] space-y-1">
                      <input
                        ref={empSearchRef}
                        type="text"
                        value={empSearchQuery}
                        onChange={(e) => {
                          setEmpSearchQuery(e.target.value);
                          setPickerActiveIdx(0);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setPickerActiveIdx((i) =>
                              matchingPickerWorkers.length > 0
                                ? Math.min(i + 1, matchingPickerWorkers.length - 1)
                                : 0
                            );
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setPickerActiveIdx((i) => Math.max(i - 1, 0));
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            const active = matchingPickerWorkers[pickerActiveIdx];
                            if (active) {
                              toggleWorkerSelection(active.id);
                            }
                          }
                        }}
                        placeholder="Search name or ID to check & add..."
                        className="win-input w-full text-[11px]"
                      />
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleSelectFiltered}
                            disabled={matchingPickerWorkers.length === 0}
                            className="win-mini-btn px-1.5 h-[18px] text-[10px] text-[#0a246a] font-bold disabled:opacity-50"
                          >
                            Check Shown ({matchingPickerWorkers.length})
                          </button>
                          {selectedWorkerIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedWorkerIds([]);
                                setVoucherNotice('');
                              }}
                              className="win-mini-btn px-1.5 h-[18px] text-[10px] text-[#800000]"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => closeEmpPicker(true)}
                          className="win-mini-btn px-2 h-[18px] text-[10px] font-bold"
                        >
                          Done
                        </button>
                      </div>
                    </div>

                    <div
                      role="listbox"
                      aria-multiselectable="true"
                      className="bg-white max-h-56 overflow-y-auto border border-[#808080]"
                    >
                      {matchingPickerWorkers.length === 0 ? (
                        <div className="px-2 py-3 text-center text-[11px] text-gray-600">
                          No employees match &ldquo;{empSearchQuery}&rdquo;
                        </div>
                      ) : (
                        matchingPickerWorkers.map((w, idx) => {
                          const cid = formatCompanyId(w.company, w.refNo, w.companyId);
                          const isChecked = selectedWorkerIdSet.has(w.id);
                          const isHighlighted = idx === pickerActiveIdx;
                          return (
                            <label
                              key={`${w.id}__${w.refNo}__${idx}`}
                              ref={(el) => {
                                pickerItemRefs.current[idx] = el;
                              }}
                              onMouseEnter={() => setPickerActiveIdx(idx)}
                              className={`flex items-center gap-2 px-2 py-1 text-[11px] border-b border-gray-200 cursor-pointer select-none ${
                                isHighlighted
                                  ? 'bg-[#0a246a] text-white font-bold'
                                  : isChecked
                                    ? 'bg-[#e6f0ff] text-[#0a246a] font-bold'
                                    : 'bg-white text-black hover:bg-[#f2f6ff]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleWorkerSelection(w.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    const nextIdx = Math.min(idx + 1, matchingPickerWorkers.length - 1);
                                    setPickerActiveIdx(nextIdx);
                                    pickerItemRefs.current[nextIdx]
                                      ?.querySelector('input')
                                      ?.focus();
                                  } else if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    if (idx === 0) {
                                      empSearchRef.current?.focus();
                                    } else {
                                      const prevIdx = idx - 1;
                                      setPickerActiveIdx(prevIdx);
                                      pickerItemRefs.current[prevIdx]
                                        ?.querySelector('input')
                                        ?.focus();
                                    }
                                  } else if (e.key === 'Enter') {
                                    e.preventDefault();
                                    toggleWorkerSelection(w.id);
                                  }
                                }}
                                className="shrink-0"
                              />
                              <span className="truncate flex-1">
                                {w.name} ({cid})
                              </span>
                              {selectedCompany === 'ALL' && (
                                <span
                                  className={`text-[10px] shrink-0 ${
                                    isHighlighted ? 'text-white/90' : 'text-gray-600'
                                  }`}
                                >
                                  {w.company}
                                </span>
                              )}
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold mb-1">Export Format:</label>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => setFormat('EXCEL')}
                    className={`glossy-cyan-btn text-[11px] py-1 px-1 ${
                      format === 'EXCEL' ? 'active-mode' : ''
                    }`}
                  >
                    Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('PDF')}
                    className={`glossy-cyan-btn text-[11px] py-1 px-1 ${
                      format === 'PDF' ? 'active-mode' : ''
                    }`}
                  >
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('BOTH')}
                    className={`glossy-cyan-btn text-[11px] py-1 px-1 ${
                      format === 'BOTH' ? 'active-mode' : ''
                    }`}
                  >
                    Both
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end pt-0.5">
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold mb-0.5">From Day / Date:</label>
                <input
                  type="date"
                  value={fromDate}
                  min={monthBounds?.min}
                  max={toDate || monthBounds?.max}
                  onChange={(e) => {
                    let next = e.target.value;
                    if (monthBounds) {
                      if (next && next < monthBounds.min) next = monthBounds.min;
                      if (next && next > monthBounds.max) next = monthBounds.max;
                    }
                    setFromDate(next);
                    if (next && toDate && next > toDate) {
                      setToDate(next);
                    }
                  }}
                  className="win-input w-full"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold mb-0.5">To Day / Date:</label>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate || monthBounds?.min}
                  max={monthBounds?.max}
                  onChange={(e) => {
                    let next = e.target.value;
                    if (monthBounds) {
                      if (next && next < monthBounds.min) next = monthBounds.min;
                      if (next && next > monthBounds.max) next = monthBounds.max;
                    }
                    setToDate(next);
                    if (next && fromDate && next < fromDate) {
                      setFromDate(next);
                    }
                  }}
                  className="win-input w-full"
                />
              </div>

              <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-2 pb-1 text-[11px]">
                <span className="font-semibold text-[#0a246a]">
                  Period:{' '}
                  {fromDate || toDate
                    ? `${fromDate ? formatShortDisplayDate(fromDate) : 'Start'} to ${toDate ? formatShortDisplayDate(toDate) : 'End'}`
                    : 'All Dates'}
                  {monthBounds && !isCustomDayRange ? ' (Full Month)' : ''}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const todayIso = getSystemMonthInfo().isoDate;
                      const todayMonth = todayIso.slice(0, 7);
                      setSelectedMonth(todayMonth);
                      setFromDate(todayIso);
                      setToDate(todayIso);
                    }}
                    className="win-mini-btn px-2 text-[10px] font-bold"
                  >
                    Today Only
                  </button>
                  {monthBounds && isCustomDayRange && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate(monthBounds.min);
                        setToDate(monthBounds.max);
                      }}
                      className="win-mini-btn px-2 text-[10px] font-bold text-[#0a246a]"
                    >
                      Full Month
                    </button>
                  )}
                  {!monthBounds && (fromDate || toDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate('');
                        setToDate('');
                      }}
                      className="win-mini-btn px-2 text-[10px] font-bold"
                    >
                      Clear Dates
                    </button>
                  )}
                </div>
              </div>
            </div>
            {selectedWorkers.length > 0 && (
              <div className="bevel-in bg-[#ffffe1] px-2 py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-bold text-[#0a246a]">
                    Selected Employees ({selectedWorkers.length}):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWorkerIds([]);
                      setVoucherNotice('');
                    }}
                    className="win-mini-btn px-2 h-[18px] text-[10px] text-[#800000] font-bold"
                  >
                    Clear All
                  </button>
                </div>
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                  {selectedWorkers.map((w) => {
                    const cid = formatCompanyId(w.company, w.refNo, w.companyId);
                    return (
                      <span
                        key={`${w.id}__${w.refNo}`}
                        className="inline-flex items-center gap-1 bg-white border border-[#0a246a] text-[#0a246a] px-1.5 py-0.5 text-[10.5px] font-semibold"
                      >
                        <span>
                          {w.name} ({cid})
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleWorkerSelection(w.id)}
                          title={`Remove ${w.name} from filter`}
                          className="text-[#800000] font-bold leading-none hover:bg-[#ffe6e6] px-0.5 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </fieldset>

          {/* Company / Employee Scope Totals Table */}
          <fieldset className="saral-group">
            <legend>
              {singleSelectedWorker
                ? `Selected Employee Totals — ${singleSelectedWorker.name} (${preview.totalEntries} Blocks)`
                : selectedWorkers.length > 1
                  ? `Selected Employees Totals (${selectedWorkers.length} Employees • ${preview.totalEntries} Blocks)`
                  : `Company-Wise Ledger Totals (${preview.totalEntries} Blocks)`}
            </legend>
            <div className="bevel-in bg-white overflow-auto">
              <table className="saral-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Workers</th>
                    <th>Blocks</th>
                    <th>Total Advance Paid (₹)</th>
                    <th>Total Recovered (₹)</th>
                    <th>Outstanding Due (₹)</th>
                    <th>Recovery %</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.companySummary.map((row) => (
                    <tr key={row.company}>
                      <td className="font-bold text-[#0a246a]">{row.company}</td>
                      <td className="text-center">{row.workers}</td>
                      <td className="text-center">{row.entries}</td>
                      <td className="text-right cell-green">{formatMoney(row.paid)}</td>
                      <td className="text-right cell-lavender">{formatMoney(row.rec)}</td>
                      <td className="text-right font-bold text-[#800000]">{formatMoney(row.due)}</td>
                      <td className="text-center font-bold">{row.pct}%</td>
                    </tr>
                  ))}
                  <tr className="bg-[#ffffe1] font-bold">
                    <td>TOTAL</td>
                    <td className="text-center">{preview.totalWorkers}</td>
                    <td className="text-center">{preview.totalEntries}</td>
                    <td className="text-right">{formatMoney(preview.totalPaid)}</td>
                    <td className="text-right">{formatMoney(preview.totalRec)}</td>
                    <td className="text-right text-[#800000]">{formatMoney(preview.totalDue)}</td>
                    <td className="text-center">
                      {preview.totalPaid > 0
                        ? `${((preview.totalRec / preview.totalPaid) * 100).toFixed(1)}%`
                        : '100.0%'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </fieldset>

          {/* Outstanding Balances or Selected Employee Transactions */}
          <fieldset className="saral-group">
            <legend>
              {singleSelectedWorker
                ? `${singleSelectedWorker.name} — Advance Transactions (${preview.scopeBlocks.length})`
                : selectedWorkers.length > 1
                  ? `Selected Employees — Balances (${selectedWorkers.length})`
                  : 'Top 15 Outstanding Worker Balances (Click row to inspect)'}
            </legend>
            <div className="bevel-in bg-white max-h-48 overflow-auto">
              {singleSelectedWorker ? (
                <table className="saral-table">
                  <thead>
                    <tr>
                      <th>Sl.No.</th>
                      <th>Advance Name</th>
                      <th>Date</th>
                      <th>Mode</th>
                      <th>Amount (₹)</th>
                      <th>Interest (₹)</th>
                      <th>Recovered (₹)</th>
                      <th>Balance Due (₹)</th>
                      <th>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.scopeBlocks.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-4 text-gray-600">
                          No advance entries found for {singleSelectedWorker.name} in this
                          period/date range. Switch Month-End Period to &ldquo;All Months&rdquo; or
                          expand the date range to see history.
                        </td>
                      </tr>
                    ) : (
                      preview.scopeBlocks.map((b, i) => {
                        const due = Math.max(0, b.amount + b.interest - b.recovered);
                        return (
                          <tr key={b.blockId}>
                            <td className="text-center font-bold">{i + 1}</td>
                            <td>{b.advanceName}</td>
                            <td className="text-center">{b.date}</td>
                            <td className="text-center font-semibold text-[#0a246a] whitespace-nowrap">
                              {b.paymentMethod || 'Cash'}
                            </td>
                            <td className="text-right cell-green">{formatMoney(b.amount)}</td>
                            <td className="text-right">{formatMoney(b.interest)}</td>
                            <td className="text-right cell-lavender">{formatMoney(b.recovered)}</td>
                            <td className={`text-right ${due > 0 ? 'cell-red' : 'font-bold text-[#004d00]'}`}>
                              {formatMoney(due)}
                            </td>
                            <td className="text-gray-700">{b.remarks}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="saral-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Company ID</th>
                      <th>Worker Name</th>
                      <th>Company</th>
                      <th>Blocks</th>
                      <th>Advance Paid (₹)</th>
                      <th>Recovered (₹)</th>
                      <th>Balance Due (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.topOutstanding.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center py-4 text-gray-600">
                          No pending balances in this selection.
                        </td>
                      </tr>
                    ) : (
                      preview.topOutstanding.map((w, i) => (
                        <tr
                          key={`${w.id}__${w.refNo}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            onSelectWorker(w.id);
                            onClose();
                          }}
                        >
                          <td className="text-center font-bold">{i + 1}</td>
                          <td className="font-bold text-[#0a246a] whitespace-nowrap">
                            {formatCompanyId(w.company, w.refNo, w.companyId)}
                          </td>
                          <td className="font-semibold text-[#0a246a]">{w.name}</td>
                          <td className="text-center font-bold">{w.company}</td>
                          <td className="text-center">{w.count}</td>
                          <td className="text-right cell-green">{formatMoney(w.paid)}</td>
                          <td className="text-right">{formatMoney(w.rec)}</td>
                          <td className="text-right cell-red">{formatMoney(w.due)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#0a246a]">
              {voucherNotice ||
                `Scope: ${
                  singleSelectedWorker
                    ? `${singleSelectedWorker.name} Only`
                    : selectedWorkers.length > 1
                      ? `${selectedWorkers.length} Selected Employees`
                      : `${selectedCompany} Companies`
                } • ${
                  fromDate || toDate
                    ? `Dates: ${fromDate ? formatShortDisplayDate(fromDate) : 'Start'}–${
                        toDate ? formatShortDisplayDate(toDate) : 'End'
                      } • `
                    : 'All Dates • '
                }Output: ${
                  format === 'BOTH'
                    ? 'Excel (.xlsx) + PDF (.pdf)'
                    : format === 'EXCEL'
                      ? 'Excel (.xlsx)'
                      : 'PDF (.pdf)'
                }`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={preview.totalEntries === 0}
                onClick={handleDownloadVouchers}
                title="Download PDF containing all employee Advance Vouchers in this report (2 vouchers per page)"
                className="glossy-cyan-btn px-3 disabled:opacity-50"
              >
                Download Vouchers ({preview.totalEntries})
              </button>
              <button type="button" onClick={handleGenerate} className="glossy-cyan-btn px-4">
                Download {format === 'BOTH' ? 'Excel & PDF' : format === 'EXCEL' ? 'Excel' : 'PDF'}
              </button>
              <button type="button" onClick={onClose} className="glossy-cyan-btn px-4">
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
