import type { ApiRequest, ApiResponse } from '../lib/httpTypes.js';
import { requireAuth } from '../lib/auth.js';
import { getDatabase, isMongoConfigured } from '../lib/mongodb.js';

interface WorkerInput {
  id: string;
  companyId: string;
  refNo: number;
  name: string;
  company: string;
  sheetName: string;
  createdByName?: string;
  createdByEmail?: string;
  createdByRole?: 'admin' | 'staff';
  createdAt?: string;
  updatedByName?: string;
  updatedByEmail?: string;
  updatedByRole?: 'admin' | 'staff';
  updatedAt?: string;
}

interface BlockInput {
  blockId: string;
  workerId: string;
  companyId: string;
  workerName: string;
  refNo: number;
  company: string;
  sheetName: string;
  slNo: number;
  advanceName: string;
  date: string;
  isoDate: string;
  monthKey: string;
  monthLabel: string;
  amount: number;
  interest: number;
  emi: number;
  installments: number;
  recovered: number;
  deductedFromSalary: number;
  directReceipts: number;
  noRecovery: boolean;
  remarks: string;
  paymentMethod?: 'Cash' | 'Bank / UPI' | 'Cheque';
  paymentRef?: string;
  enteredByName?: string;
  enteredByEmail?: string;
  enteredByRole?: 'admin' | 'staff';
  enteredAt?: string;
  updatedByName?: string;
  updatedByEmail?: string;
  updatedByRole?: 'admin' | 'staff';
  updatedAt?: string;
}

function asCleanRole(val: unknown): 'admin' | 'staff' | undefined {
  return val === 'admin' || val === 'staff' ? val : undefined;
}

function asCleanPaymentMethod(val: unknown): 'Cash' | 'Bank / UPI' | 'Cheque' | undefined {
  return val === 'Cash' || val === 'Bank / UPI' || val === 'Cheque' ? val : undefined;
}

function asCleanString(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function asFiniteNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeCompany(val: unknown): string {
  const upper = asCleanString(val, 40).toUpperCase();
  if (upper === 'JEI' || upper === 'JAYAM') return 'JAYAM';
  return upper || 'SVJ';
}

function normalizeCompanyId(company: string, refNo: number, rawId: unknown): string {
  const clean = asCleanString(rawId, 60).toUpperCase();
  if (clean) {
    return clean.replace(/^JEI(?=[-_0-9])/, 'JAYAM');
  }
  return `${company}-${String(Math.max(1, refNo)).padStart(3, '0')}`;
}

function sanitizeWorker(raw: Record<string, unknown>): WorkerInput | null {
  const id = asCleanString(raw.id, 64);
  const name = asCleanString(raw.name, 120);
  if (!id || !name) return null;
  const refNo = Math.max(0, Math.round(asFiniteNumber(raw.refNo, 0)));
  const company = normalizeCompany(raw.company);
  const companyId = normalizeCompanyId(company, refNo, raw.companyId);
  const sheetName = (asCleanString(raw.sheetName, 80) || `Sheet-01 (${company})`).replace(
    /\(JEI\)/gi,
    '(JAYAM)'
  );
  return {
    id,
    companyId,
    refNo,
    name,
    company,
    sheetName,
    ...(asCleanString(raw.createdByName, 80) ? { createdByName: asCleanString(raw.createdByName, 80) } : {}),
    ...(asCleanString(raw.createdByEmail, 120) ? { createdByEmail: asCleanString(raw.createdByEmail, 120) } : {}),
    ...(asCleanRole(raw.createdByRole) ? { createdByRole: asCleanRole(raw.createdByRole) } : {}),
    ...(asCleanString(raw.createdAt, 40) ? { createdAt: asCleanString(raw.createdAt, 40) } : {}),
    ...(asCleanString(raw.updatedByName, 80) ? { updatedByName: asCleanString(raw.updatedByName, 80) } : {}),
    ...(asCleanString(raw.updatedByEmail, 120) ? { updatedByEmail: asCleanString(raw.updatedByEmail, 120) } : {}),
    ...(asCleanRole(raw.updatedByRole) ? { updatedByRole: asCleanRole(raw.updatedByRole) } : {}),
    ...(asCleanString(raw.updatedAt, 40) ? { updatedAt: asCleanString(raw.updatedAt, 40) } : {})
  };
}

function sanitizeBlock(raw: Record<string, unknown>): BlockInput | null {
  const blockId = asCleanString(raw.blockId, 80);
  const workerId = asCleanString(raw.workerId, 64);
  const workerName = asCleanString(raw.workerName, 120);
  if (!blockId || !workerId || !workerName) return null;

  const refNo = Math.max(0, Math.round(asFiniteNumber(raw.refNo, 0)));
  const company = normalizeCompany(raw.company);
  const companyId = normalizeCompanyId(company, refNo, raw.companyId);
  const sheetName = (asCleanString(raw.sheetName, 80) || `Sheet-01 (${company})`).replace(
    /\(JEI\)/gi,
    '(JAYAM)'
  );

  return {
    blockId,
    workerId,
    companyId,
    workerName,
    refNo,
    company,
    sheetName,
    slNo: Math.max(1, Math.round(asFiniteNumber(raw.slNo, 1))),
    advanceName: asCleanString(raw.advanceName, 80) || 'Salary Advance',
    date: asCleanString(raw.date, 20),
    isoDate: asCleanString(raw.isoDate, 20),
    monthKey: asCleanString(raw.monthKey, 12),
    monthLabel: asCleanString(raw.monthLabel, 20),
    amount: Math.max(0, asFiniteNumber(raw.amount, 0)),
    interest: Math.max(0, asFiniteNumber(raw.interest, 0)),
    emi: Math.max(0, asFiniteNumber(raw.emi, 0)),
    installments: Math.max(1, Math.round(asFiniteNumber(raw.installments, 1))),
    recovered: Math.max(0, asFiniteNumber(raw.recovered, 0)),
    deductedFromSalary: Math.max(0, asFiniteNumber(raw.deductedFromSalary, 0)),
    directReceipts: Math.max(0, asFiniteNumber(raw.directReceipts, 0)),
    noRecovery: Boolean(raw.noRecovery),
    remarks: asCleanString(raw.remarks, 250),
    ...(asCleanPaymentMethod(raw.paymentMethod)
      ? { paymentMethod: asCleanPaymentMethod(raw.paymentMethod) }
      : {}),
    ...(asCleanString(raw.paymentRef, 80) ? { paymentRef: asCleanString(raw.paymentRef, 80) } : {}),
    ...(asCleanString(raw.enteredByName, 80) ? { enteredByName: asCleanString(raw.enteredByName, 80) } : {}),
    ...(asCleanString(raw.enteredByEmail, 120) ? { enteredByEmail: asCleanString(raw.enteredByEmail, 120) } : {}),
    ...(asCleanRole(raw.enteredByRole) ? { enteredByRole: asCleanRole(raw.enteredByRole) } : {}),
    ...(asCleanString(raw.enteredAt, 40) ? { enteredAt: asCleanString(raw.enteredAt, 40) } : {}),
    ...(asCleanString(raw.updatedByName, 80) ? { updatedByName: asCleanString(raw.updatedByName, 80) } : {}),
    ...(asCleanString(raw.updatedByEmail, 120) ? { updatedByEmail: asCleanString(raw.updatedByEmail, 120) } : {}),
    ...(asCleanRole(raw.updatedByRole) ? { updatedByRole: asCleanRole(raw.updatedByRole) } : {}),
    ...(asCleanString(raw.updatedAt, 40) ? { updatedAt: asCleanString(raw.updatedAt, 40) } : {})
  };
}

function stripDeductionFieldsForStaff(block: BlockInput): BlockInput {
  return {
    ...block,
    interest: 0,
    emi: 0,
    installments: 1,
    recovered: 0,
    deductedFromSalary: 0,
    directReceipts: 0,
    noRecovery: false
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (!isMongoConfigured()) {
    return res.status(503).json({ error: 'MONGODB_URI not configured', fallback: true });
  }

  const authUser = await requireAuth(req, res);
  if (!authUser) return;
  const isAdmin = authUser.role === 'admin';

  try {
    const db = await getDatabase();
    const workersCol = db.collection<WorkerInput>('workers');
    const blocksCol = db.collection<BlockInput>('ledger_blocks');

    if (req.method === 'GET') {
      const [rawWorkers, rawBlocks] = await Promise.all([
        workersCol.find({}, { projection: { _id: 0 } }).sort({ refNo: 1 }).toArray(),
        blocksCol.find({}, { projection: { _id: 0 } }).toArray()
      ]);

      const exactSeen = new Set<string>();
      const usedIds = new Set<string>();
      const collisionRemap = new Map<string, string>();
      const workers: WorkerInput[] = [];

      for (const rw of rawWorkers) {
        const w = sanitizeWorker(rw as unknown as Record<string, unknown>);
        if (!w) continue;
        const cleanName = w.name.trim().toUpperCase();
        const exactKey = `${w.id}::${cleanName}::${w.company}`;
        if (exactSeen.has(exactKey)) continue;
        exactSeen.add(exactKey);

        let finalId = w.id;
        if (usedIds.has(finalId)) {
          const slug = cleanName.replace(/[^A-Z0-9]+/g, '').slice(0, 12) || 'DUP';
          let candidate = `${w.id}-${slug}`;
          let suffix = 2;
          while (usedIds.has(candidate)) {
            candidate = `${w.id}-${slug}-${suffix++}`;
          }
          collisionRemap.set(`${w.id}::${cleanName}`, candidate);
          finalId = candidate;
        }
        usedIds.add(finalId);
        workers.push({ ...w, id: finalId, name: cleanName });
      }

      const workerCompanyIdMap = new Map(workers.map((w) => [w.id, w.companyId]));
      const blockSeen = new Set<string>();
      const blocks: BlockInput[] = [];
      for (const rb of rawBlocks) {
        const b = sanitizeBlock(rb as unknown as Record<string, unknown>);
        if (!b || blockSeen.has(b.blockId)) continue;
        blockSeen.add(b.blockId);
        const cleanName = b.workerName.trim().toUpperCase();
        const remappedId = collisionRemap.get(`${b.workerId}::${cleanName}`) ?? b.workerId;
        blocks.push({
          ...b,
          workerId: remappedId,
          workerName: cleanName,
          companyId: workerCompanyIdMap.get(remappedId) ?? b.companyId
        });
      }

      return res.status(200).json({ workers, blocks });
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = asCleanString(body.action, 40);

      if (action === 'replace_all') {
        if (!isAdmin) {
          return res.status(403).json({ error: 'Only Admin can replace or import the full ledger.' });
        }
        const rawWorkers = Array.isArray(body.workers) ? body.workers : [];
        const rawBlocks = Array.isArray(body.blocks) ? body.blocks : [];

        const exactSeen = new Set<string>();
        const usedIds = new Set<string>();
        const cleanWorkers: WorkerInput[] = [];
        for (const rw of rawWorkers) {
          if (!rw || typeof rw !== 'object') continue;
          const w = sanitizeWorker(rw as Record<string, unknown>);
          if (!w) continue;
          const cleanName = w.name.trim().toUpperCase();
          const exactKey = `${w.id}::${cleanName}::${w.company}`;
          if (exactSeen.has(exactKey)) continue;
          exactSeen.add(exactKey);
          let finalId = w.id;
          if (usedIds.has(finalId)) {
            const slug = cleanName.replace(/[^A-Z0-9]+/g, '').slice(0, 12) || 'DUP';
            let candidate = `${w.id}-${slug}`;
            let suffix = 2;
            while (usedIds.has(candidate)) {
              candidate = `${w.id}-${slug}-${suffix++}`;
            }
            finalId = candidate;
          }
          usedIds.add(finalId);
          cleanWorkers.push({ ...w, id: finalId, name: cleanName });
        }

        const blockSeen = new Set<string>();
        const cleanBlocks: BlockInput[] = [];
        for (const rb of rawBlocks) {
          if (!rb || typeof rb !== 'object') continue;
          const b = sanitizeBlock(rb as Record<string, unknown>);
          if (!b || blockSeen.has(b.blockId)) continue;
          blockSeen.add(b.blockId);
          cleanBlocks.push(b);
        }

        await workersCol.deleteMany({});
        await blocksCol.deleteMany({});
        if (cleanWorkers.length > 0) await workersCol.insertMany(cleanWorkers);
        if (cleanBlocks.length > 0) await blocksCol.insertMany(cleanBlocks);

        return res.status(200).json({
          ok: true,
          workers: cleanWorkers.length,
          blocks: cleanBlocks.length
        });
      }

      if (action === 'create_worker') {
        const rawWorker = body.worker;
        if (!rawWorker || typeof rawWorker !== 'object') {
          return res.status(400).json({ error: 'Invalid worker payload' });
        }
        const parsedWorker = sanitizeWorker(rawWorker as Record<string, unknown>);
        if (!parsedWorker) {
          return res.status(400).json({ error: 'Missing required worker fields' });
        }
        const nowIso = new Date().toISOString();
        const cleanWorker: WorkerInput = {
          ...parsedWorker,
          createdByName: authUser.name,
          createdByEmail: authUser.email,
          createdByRole: authUser.role,
          createdAt: nowIso,
          updatedByName: authUser.name,
          updatedByEmail: authUser.email,
          updatedByRole: authUser.role,
          updatedAt: nowIso
        };
        await workersCol.updateOne(
          { id: { $eq: cleanWorker.id } },
          { $set: cleanWorker },
          { upsert: true }
        );

        let cleanBlock: BlockInput | null = null;
        if (body.block && typeof body.block === 'object') {
          const parsedBlock = sanitizeBlock(body.block as Record<string, unknown>);
          if (parsedBlock) {
            cleanBlock = {
              ...(isAdmin ? parsedBlock : stripDeductionFieldsForStaff(parsedBlock)),
              enteredByName: authUser.name,
              enteredByEmail: authUser.email,
              enteredByRole: authUser.role,
              enteredAt: nowIso,
              updatedByName: authUser.name,
              updatedByEmail: authUser.email,
              updatedByRole: authUser.role,
              updatedAt: nowIso
            };
            await blocksCol.updateOne(
              { blockId: { $eq: cleanBlock.blockId } },
              { $set: cleanBlock },
              { upsert: true }
            );
          }
        }
        return res.status(201).json({ ok: true, worker: cleanWorker, block: cleanBlock });
      }

      if (action === 'update_worker_name') {
        if (!isAdmin) {
          return res.status(403).json({ error: 'Only Admin can edit employee names.' });
        }
        const workerId = asCleanString(body.workerId, 64);
        const cleanName = asCleanString(body.name, 120).toUpperCase();
        if (!workerId || !cleanName) {
          return res.status(400).json({ error: 'workerId and non-empty name are required' });
        }
        const nowIso = new Date().toISOString();
        await Promise.all([
          workersCol.updateOne(
            { id: { $eq: workerId } },
            {
              $set: {
                name: cleanName,
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              }
            }
          ),
          blocksCol.updateMany(
            { workerId: { $eq: workerId } },
            {
              $set: {
                workerName: cleanName,
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              }
            }
          )
        ]);
        return res.status(200).json({ ok: true, workerId, name: cleanName });
      }

      if (action === 'update_worker_company_id') {
        if (!isAdmin) {
          return res.status(403).json({ error: 'Only Admin can edit employee Company IDs.' });
        }
        const workerId = asCleanString(body.workerId, 64);
        const cleanCompanyId = asCleanString(body.companyId, 40).toUpperCase();
        if (!workerId || !cleanCompanyId) {
          return res.status(400).json({ error: 'workerId and non-empty companyId are required' });
        }
        const duplicate = await workersCol.findOne({
          id: { $ne: workerId },
          companyId: { $eq: cleanCompanyId }
        });
        if (duplicate) {
          return res.status(409).json({
            error: `Company ID ${cleanCompanyId} is already assigned to ${duplicate.name}.`
          });
        }
        const nowIso = new Date().toISOString();
        await Promise.all([
          workersCol.updateOne(
            { id: { $eq: workerId } },
            {
              $set: {
                companyId: cleanCompanyId,
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              }
            }
          ),
          blocksCol.updateMany(
            { workerId: { $eq: workerId } },
            {
              $set: {
                companyId: cleanCompanyId,
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              }
            }
          )
        ]);
        return res.status(200).json({ ok: true, workerId, companyId: cleanCompanyId });
      }

      if (action === 'update_block_payment') {
        const blockId = asCleanString(body.blockId, 80);
        const paymentMethod = asCleanPaymentMethod(body.paymentMethod) ?? 'Cash';
        const paymentRef = asCleanString(body.paymentRef, 80);
        if (!blockId) {
          return res.status(400).json({ error: 'blockId is required' });
        }
        const existingBlock = await blocksCol.findOne(
          { blockId: { $eq: blockId } },
          { projection: { workerId: 1 } }
        );
        const nowIso = new Date().toISOString();

        if (!existingBlock) {
          // If the block creation request hasn't landed yet, allow upserting from optional sanitized snapshot
          if (body.block && typeof body.block === 'object') {
            const parsedSnap = sanitizeBlock(body.block as Record<string, unknown>);
            if (parsedSnap && parsedSnap.blockId === blockId) {
              const cleanSnap: BlockInput = {
                ...(isAdmin ? parsedSnap : stripDeductionFieldsForStaff(parsedSnap)),
                paymentMethod,
                paymentRef,
                enteredByName: parsedSnap.enteredByName || authUser.name,
                enteredByEmail: parsedSnap.enteredByEmail || authUser.email,
                enteredByRole: parsedSnap.enteredByRole || authUser.role,
                enteredAt: parsedSnap.enteredAt || nowIso,
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              };
              await blocksCol.updateOne(
                { blockId: { $eq: blockId } },
                { $set: cleanSnap },
                { upsert: true }
              );
              return res.status(200).json({ ok: true, blockId, paymentMethod, paymentRef });
            }
          }
          return res.status(404).json({ error: 'Ledger block not found' });
        }

        await Promise.all([
          blocksCol.updateOne(
            { blockId: { $eq: blockId } },
            {
              $set: {
                paymentMethod,
                paymentRef,
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              }
            }
          ),
          workersCol.updateOne(
            { id: { $eq: existingBlock.workerId } },
            {
              $set: {
                updatedByName: authUser.name,
                updatedByEmail: authUser.email,
                updatedByRole: authUser.role,
                updatedAt: nowIso
              }
            }
          )
        ]);
        return res.status(200).json({ ok: true, blockId, paymentMethod, paymentRef });
      }

      const rawBlock = body.block;
      if (!rawBlock || typeof rawBlock !== 'object') {
        return res.status(400).json({ error: 'Invalid block payload' });
      }
      const parsedBlock = sanitizeBlock(rawBlock as Record<string, unknown>);
      if (!parsedBlock) {
        return res.status(400).json({ error: 'Missing required block fields' });
      }
      const existingBlock = await blocksCol.findOne(
        { blockId: { $eq: parsedBlock.blockId } },
        {
          projection: {
            paymentMethod: 1,
            paymentRef: 1,
            enteredByName: 1,
            enteredByEmail: 1,
            enteredByRole: 1,
            enteredAt: 1
          }
        }
      );
      const nowIso = new Date().toISOString();
      const resolvedPaymentMethod =
        existingBlock?.paymentMethod && (!parsedBlock.paymentMethod || parsedBlock.paymentMethod === 'Cash')
          ? existingBlock.paymentMethod
          : parsedBlock.paymentMethod ?? existingBlock?.paymentMethod ?? 'Cash';
      const resolvedPaymentRef =
        parsedBlock.paymentRef || existingBlock?.paymentRef || '';
      const cleanBlock: BlockInput = {
        ...(isAdmin ? parsedBlock : stripDeductionFieldsForStaff(parsedBlock)),
        paymentMethod: resolvedPaymentMethod,
        paymentRef: resolvedPaymentRef,
        enteredByName: existingBlock?.enteredByName || authUser.name,
        enteredByEmail: existingBlock?.enteredByEmail || authUser.email,
        enteredByRole: existingBlock?.enteredByRole || authUser.role,
        enteredAt: existingBlock?.enteredAt || nowIso,
        updatedByName: authUser.name,
        updatedByEmail: authUser.email,
        updatedByRole: authUser.role,
        updatedAt: nowIso
      };

      await Promise.all([
        blocksCol.updateOne(
          { blockId: { $eq: cleanBlock.blockId } },
          { $set: cleanBlock },
          { upsert: true }
        ),
        workersCol.updateOne(
          { id: { $eq: cleanBlock.workerId } },
          {
            $set: {
              updatedByName: authUser.name,
              updatedByEmail: authUser.email,
              updatedByRole: authUser.role,
              updatedAt: nowIso
            }
          }
        )
      ]);
      return res.status(201).json({ ok: true, block: cleanBlock });
    }

    if (req.method === 'PATCH') {
      if (!isAdmin) {
        return res.status(403).json({
          error: 'Only Admin can set monthly salary deductions or edit existing entries.'
        });
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawBlock = body.block;
      if (!rawBlock || typeof rawBlock !== 'object') {
        return res.status(400).json({ error: 'Invalid block payload' });
      }
      const parsedBlock = sanitizeBlock(rawBlock as Record<string, unknown>);
      if (!parsedBlock) {
        return res.status(400).json({ error: 'Missing required block fields' });
      }

      const existingBlock = await blocksCol.findOne(
        { blockId: { $eq: parsedBlock.blockId } },
        {
          projection: {
            enteredByName: 1,
            enteredByEmail: 1,
            enteredByRole: 1,
            enteredAt: 1,
            paymentMethod: 1,
            paymentRef: 1
          }
        }
      );
      const nowIso = new Date().toISOString();
      const resolvedPaymentMethod =
        parsedBlock.paymentMethod ?? existingBlock?.paymentMethod ?? 'Cash';
      const resolvedPaymentRef =
        parsedBlock.paymentRef !== undefined
          ? parsedBlock.paymentRef
          : existingBlock?.paymentRef ?? '';
      const cleanBlock: BlockInput = {
        ...parsedBlock,
        paymentMethod: resolvedPaymentMethod,
        paymentRef: resolvedPaymentRef,
        enteredByName: existingBlock?.enteredByName || parsedBlock.enteredByName || authUser.name,
        enteredByEmail: existingBlock?.enteredByEmail || parsedBlock.enteredByEmail || authUser.email,
        enteredByRole: existingBlock?.enteredByRole || parsedBlock.enteredByRole || authUser.role,
        enteredAt: existingBlock?.enteredAt || parsedBlock.enteredAt || nowIso,
        updatedByName: authUser.name,
        updatedByEmail: authUser.email,
        updatedByRole: authUser.role,
        updatedAt: nowIso
      };

      await Promise.all([
        blocksCol.updateOne(
          { blockId: { $eq: cleanBlock.blockId } },
          { $set: cleanBlock }
        ),
        workersCol.updateOne(
          { id: { $eq: cleanBlock.workerId } },
          {
            $set: {
              updatedByName: authUser.name,
              updatedByEmail: authUser.email,
              updatedByRole: authUser.role,
              updatedAt: nowIso
            }
          }
        )
      ]);
      return res.status(200).json({ ok: true, block: cleanBlock });
    }

    if (req.method === 'DELETE') {
      if (!isAdmin) {
        return res.status(403).json({
          error: 'Only Admin can delete ledger entries or employees.'
        });
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const workerId = asCleanString(req.query.workerId ?? body.workerId, 64);
      const reqWorkerName = asCleanString(req.query.workerName ?? body.workerName, 120).toUpperCase();
      const reqCompanyId = asCleanString(req.query.companyId ?? body.companyId, 60).toUpperCase();
      const reqRefNoRaw = Number(req.query.refNo ?? body.refNo);
      const hasRefNo = Number.isFinite(reqRefNoRaw) && reqRefNoRaw > 0;

      if (workerId) {
        const photosCol = db.collection<{ workerKey: string }>('employee_photos');

        // Look up by exact workerId; if client deduplicated a colliding id (e.g. W-SVJB128-SUMANSAU),
        // also inspect documents matching companyId or name so the exact duplicate doc in MongoDB is removed!
        let matches = await workersCol.find({ id: { $eq: workerId } }).toArray();
        if (matches.length === 0 && (reqCompanyId || reqWorkerName)) {
          const fallbackQuery: Record<string, unknown> = {};
          if (reqCompanyId) fallbackQuery.companyId = { $eq: reqCompanyId };
          if (reqWorkerName) fallbackQuery.name = { $eq: reqWorkerName };
          matches = await workersCol.find(fallbackQuery).toArray();
        }

        let deletedBlocksCount = 0;
        let deletedWorkerDocs = 0;
        let existingWorker = matches[0];

        if (matches.length > 1) {
          // Multiple docs share the same id/companyId — pick ONLY the exact requested employee doc(s)
          const targeted = matches.filter((m) => {
            const nameMatch = !reqWorkerName || m.name.trim().toUpperCase() === reqWorkerName;
            const cidMatch = !reqCompanyId || m.companyId.trim().toUpperCase() === reqCompanyId;
            return nameMatch && cidMatch;
          });
          const exactByRef =
            hasRefNo && targeted.length > 1
              ? targeted.filter((m) => m.refNo === reqRefNoRaw)
              : [];
          const toDelete =
            exactByRef.length > 0 ? exactByRef : targeted.length > 0 ? targeted : [matches[0]];
          existingWorker = toDelete[0];

          const targetIds = toDelete.map((d) => (d as unknown as { _id: unknown })._id);
          const delW = await workersCol.deleteMany({ _id: { $in: targetIds } as never });
          deletedWorkerDocs = delW.deletedCount;

          // Delete blocks ONLY if no remaining doc shares the exact same (id + name)
          const deletedNames = new Set(toDelete.map((d) => d.name.trim().toUpperCase()));
          const remainingSameId = await workersCol.find({ id: { $eq: existingWorker.id } }).toArray();
          const remainingNames = new Set(remainingSameId.map((d) => d.name.trim().toUpperCase()));
          for (const dName of deletedNames) {
            if (!remainingNames.has(dName)) {
              const delB = await blocksCol.deleteMany({
                workerId: { $eq: existingWorker.id },
                workerName: { $eq: dName }
              });
              deletedBlocksCount += delB.deletedCount;
            }
          }
        } else if (matches.length === 1) {
          existingWorker = matches[0];
          const [delW, delB] = await Promise.all([
            workersCol.deleteOne({ _id: (existingWorker as unknown as { _id: unknown })._id } as never),
            blocksCol.deleteMany({ workerId: { $eq: existingWorker.id } })
          ]);
          deletedWorkerDocs = delW.deletedCount;
          deletedBlocksCount = delB.deletedCount;
        }

        if (existingWorker) {
          const cleanName = existingWorker.name.trim().toUpperCase();
          const cleanCid = existingWorker.companyId.trim().toUpperCase();
          const [otherWithId, otherWithName, otherWithCid] = await Promise.all([
            workersCol.findOne({ id: { $eq: existingWorker.id } }),
            cleanName ? workersCol.findOne({ name: { $eq: cleanName } }) : Promise.resolve(null),
            cleanCid ? workersCol.findOne({ companyId: { $eq: cleanCid } }) : Promise.resolve(null)
          ]);
          const photoDeletes: Promise<unknown>[] = [];
          if (!otherWithId) {
            photoDeletes.push(photosCol.deleteOne({ workerKey: { $eq: existingWorker.id } }));
          }
          if (!otherWithName && cleanName) {
            photoDeletes.push(photosCol.deleteOne({ workerKey: { $eq: `name:${cleanName}` } }));
            if (existingWorker.name !== cleanName) {
              photoDeletes.push(
                photosCol.deleteOne({ workerKey: { $eq: `name:${existingWorker.name}` } })
              );
            }
          }
          if (!otherWithCid && cleanCid) {
            photoDeletes.push(photosCol.deleteOne({ workerKey: { $eq: `cid:${cleanCid}` } }));
          }
          if (photoDeletes.length > 0) {
            await Promise.all(photoDeletes);
          }
        }

        return res.status(200).json({
          ok: true,
          workerId,
          deletedWorkers: deletedWorkerDocs,
          deletedBlocks: deletedBlocksCount
        });
      }

      const blockId = asCleanString(req.query.blockId ?? body.blockId, 80);
      if (!blockId) {
        return res.status(400).json({ error: 'blockId or workerId is required' });
      }
      await blocksCol.deleteOne({ blockId: { $eq: blockId } });
      return res.status(200).json({ ok: true, blockId });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Database operation failed'
    });
  }
}
