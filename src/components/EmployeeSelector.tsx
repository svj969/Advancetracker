import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_WORKER_STATS, formatMoney } from '../data/initialDataset';
import type { Worker, WorkerStats } from '../types/ledger';
import { resolveWorkerPhoto } from '../utils/photoStore';

interface EmployeeSelectorProps {
  workers: Worker[];
  selectedWorkerId: string;
  statsMap: Map<string, WorkerStats>;
  photos: Record<string, string>;
  isNewMode: boolean;
  newWorkerName: string;
  onChangeNewWorkerName: (name: string) => void;
  onSelect: (workerId: string) => void;
}

export const EmployeeSelector: React.FC<EmployeeSelectorProps> = ({
  workers,
  selectedWorkerId,
  statsMap,
  photos,
  isNewMode,
  newWorkerName,
  onChangeNewWorkerName,
  onSelect
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const newNameInputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIndex = useMemo(
    () => workers.findIndex((w) => w.id === selectedWorkerId),
    [workers, selectedWorkerId]
  );

  const selectedWorker = selectedIndex >= 0 ? workers[selectedIndex] : workers[0];

  const matchingWorkers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.companyId && w.companyId.toLowerCase().includes(q)) ||
        w.company.toLowerCase().includes(q) ||
        String(w.refNo).includes(q) ||
        w.sheetName.toLowerCase().includes(q)
    );
  }, [workers, query]);

  const visibleWorkers = useMemo(() => matchingWorkers.slice(0, 80), [matchingWorkers]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const currentIdx = visibleWorkers.findIndex((w) => w.id === selectedWorkerId);
      setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
      setTimeout(() => searchInputRef.current?.focus(), 0);
    } else {
      setQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && itemRefs.current[activeIndex]) {
      itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex, visibleWorkers.length]);

  useEffect(() => {
    if (isNewMode) {
      setIsOpen(false);
      setTimeout(() => newNameInputRef.current?.focus(), 0);
    }
  }, [isNewMode]);

  const handleStep = (delta: number) => {
    if (workers.length === 0) return;
    const base = selectedIndex >= 0 ? selectedIndex : 0;
    const nextIdx = (base + delta + workers.length) % workers.length;
    onSelect(workers[nextIdx].id);
  };

  const restoreTriggerFocus = () => {
    setTimeout(() => {
      if (!isNewMode) {
        triggerButtonRef.current?.focus();
      }
    }, 0);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      handleStep(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      handleStep(1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen((v) => !v);
    } else if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      /[a-zA-Z0-9]/.test(e.key)
    ) {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(true);
      setQuery(e.key);
      setActiveIndex(0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(0, visibleWorkers.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const chosen = visibleWorkers[activeIndex];
      if (chosen) {
        onSelect(chosen.id);
        setIsOpen(false);
        restoreTriggerFocus();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      restoreTriggerFocus();
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center gap-1 w-full">
      {isNewMode ? (
        <div className="bevel-in flex-1 min-w-0 h-[21px] flex items-center justify-between p-[1px] bg-white">
          <input
            ref={newNameInputRef}
            type="text"
            value={newWorkerName}
            onChange={(e) => onChangeNewWorkerName(e.target.value)}
            placeholder="Enter new employee name (or click ▼ for existing)..."
            className="flex-1 min-w-0 h-full px-1.5 text-[11px] font-bold text-black bg-[#fffff0] outline-none"
          />
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            title="Select an existing employee"
            className="win-mini-btn h-full min-w-[18px] px-1 text-[9.5px] leading-none shrink-0"
          >
            ▼
          </button>
        </div>
      ) : (
        <button
          ref={triggerButtonRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((v) => !v)}
          onKeyDown={handleTriggerKeyDown}
          disabled={workers.length === 0}
          className="bevel-in flex-1 min-w-0 h-[21px] flex items-center justify-between p-[1px] bg-white cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-dotted focus-visible:outline-[#0a246a]"
        >
          <div className="bg-[#0a246a] text-white font-bold text-[11px] px-1.5 h-full flex items-center flex-1 min-w-0 truncate">
            {selectedWorker
              ? `${selectedWorker.name} (${selectedWorker.companyId}) [${selectedWorker.company}]`
              : '-- No Matching Workers --'}
          </div>
          <span className="win-mini-btn h-full min-w-[18px] px-1 text-[9.5px] leading-none shrink-0">
            ▼
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => handleStep(-1)}
        disabled={workers.length <= 1}
        title="Previous Employee (←)"
        className="win-mini-btn shrink-0"
      >
        ◀
      </button>
      <button
        type="button"
        onClick={() => handleStep(1)}
        disabled={workers.length <= 1}
        title="Next Employee (→)"
        className="win-mini-btn shrink-0"
      >
        ▶
      </button>

      {isOpen && (
        <div
          role="listbox"
          onKeyDown={handleKeyDown}
          className="bevel-out absolute left-0 right-0 top-[23px] z-50 shadow-lg"
        >
          <div className="p-1 bg-[#d4d0c8] border-b border-[#808080] flex items-center gap-1.5">
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Type name, company, or ref no..."
              className="win-input flex-1 text-[11px]"
            />
            <span className="text-[11px] font-bold text-black px-1 whitespace-nowrap">
              {matchingWorkers.length} found
            </span>
          </div>

          <div className="bg-white max-h-64 overflow-y-auto border border-[#808080]">
            {visibleWorkers.length === 0 ? (
              <div className="px-2 py-4 text-center text-[11px] text-gray-700">
                No employees match &ldquo;{query}&rdquo;
              </div>
            ) : (
              visibleWorkers.map((w, idx) => {
                const st = statsMap.get(w.id) ?? EMPTY_WORKER_STATS;
                const isSelected = !isNewMode && w.id === selectedWorkerId;
                const isActive = idx === activeIndex;
                const photo = resolveWorkerPhoto(photos, w);
                return (
                  <button
                    key={`${w.id}__${w.refNo}__${idx}`}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={-1}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onSelect(w.id);
                      setIsOpen(false);
                      restoreTriggerFocus();
                    }}
                    className={`w-full px-2 py-1 flex items-center justify-between gap-2 text-left text-[11px] border-b border-gray-200 ${
                      isActive
                        ? 'bg-[#0a246a] text-white font-bold'
                        : isSelected
                          ? 'bg-[#e6f0ff] text-[#0a246a] font-bold'
                          : 'bg-white text-black hover:bg-[#e8f1ff]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      {photo && (
                        <img
                          src={photo}
                          alt={w.name}
                          referrerPolicy="no-referrer"
                          className="w-4 h-4 object-cover border border-gray-400 shrink-0"
                        />
                      )}
                      <span className="truncate">
                        {w.name} • ID: {w.companyId} [{w.company}]
                      </span>
                    </span>
                    <span className="tabular-nums shrink-0">
                      {st.totalDue > 0 ? `Due: ₹${formatMoney(st.totalDue)}` : 'Cleared'}
                    </span>
                  </button>
                );
              })
            )}
            {matchingWorkers.length > visibleWorkers.length && (
              <div className="px-2 py-1 text-center text-[11px] bg-[#ffffe1] text-black border-t border-[#808080]">
                Showing top {visibleWorkers.length} of {matchingWorkers.length} — type to filter
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
