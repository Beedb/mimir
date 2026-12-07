/**
 * Histórico de operações e desfazer com verificação de dependências.
 *
 * `saveRecord` / `deleteRecord` gravam o registro e a entrada de histórico na
 * mesma transação. `undo` só restaura o estado anterior se o registro ainda
 * estiver exatamente na revisão produzida pela operação — se uma operação
 * posterior o alterou, é preciso desfazê-la antes (dependência).
 */
import { getDb } from '@/core/database/db';
import type { BaseRecord, HistoryRecord } from '@/core/database/types';
import { events } from '@/core/events/eventBus';
import { createId, nowIso } from '@/shared/utilities/ids';

type RecordTable =
  | 'characters'
  | 'sheets'
  | 'campaigns'
  | 'sessions'
  | 'documents'
  | 'annotations'
  | 'folders'
  | 'npcs'
  | 'enemies'
  | 'images'
  | 'maps'
  | 'combats'
  | 'preparations'
  | 'randomLists'
  | 'generated'
  | 'systems';

let lastSeq = 0;
/** Identificador, data e sequência monotônica para entradas de histórico. */
export function historyStamp(): { id: string; at: string; seq: number } {
  lastSeq = Math.max(Date.now() * 1000, lastSeq + 1);
  return { id: createId(), at: nowIso(), seq: lastSeq };
}

export interface LogInput {
  module: string;
  action: string;
  summary: string;
  entityType?: string;
  entityId?: string;
  /** Dados extras para exibição (ex.: detalhes de uma rolagem). */
  data?: unknown;
}

export async function logOperation(input: LogInput): Promise<HistoryRecord> {
  const rec: HistoryRecord = { ...historyStamp(), ...input, undoable: false };
  await getDb().history.put(rec);
  events.emit('history:changed', { id: rec.id });
  return rec;
}

export async function saveRecord<T extends BaseRecord>(
  table: RecordTable,
  record: Omit<T, 'createdAt' | 'updatedAt' | 'rev'> & Partial<BaseRecord>,
  log: LogInput,
): Promise<T> {
  const db = getDb();
  return db.transaction('rw', db.table(table), db.history, async () => {
    const before = (await db.table(table).get(record.id)) as T | undefined;
    const now = nowIso();
    const after = {
      ...record,
      createdAt: before?.createdAt ?? record.createdAt ?? now,
      updatedAt: now,
      rev: (before?.rev ?? 0) + 1,
    } as T;
    await db.table(table).put(after);
    await db.history.put({
      ...historyStamp(),
      ...log,
      entityType: log.entityType ?? table,
      entityId: record.id,
      table,
      before: before ?? null,
      after,
      undoable: true,
    });
    return after;
  });
}

export async function deleteRecord(table: RecordTable, id: string, log: LogInput): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.table(table), db.history, async () => {
    const before = await db.table(table).get(id);
    if (!before) return;
    await db.table(table).delete(id);
    await db.history.put({
      ...historyStamp(),
      ...log,
      entityType: log.entityType ?? table,
      entityId: id,
      table,
      before,
      after: null,
      undoable: true,
    });
  });
}

export class UndoBlockedError extends Error {}

export async function undo(historyId: string): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.tables, async () => {
    const h = await db.history.get(historyId);
    if (!h) throw new UndoBlockedError('Operação não encontrada.');
    if (!h.undoable || !h.table) throw new UndoBlockedError('Esta operação não pode ser desfeita.');
    if (h.undone) throw new UndoBlockedError('Esta operação já foi desfeita.');
    const table = db.table(h.table);
    const current = (await table.get(h.entityId!)) as BaseRecord | undefined;
    const after = h.after as BaseRecord | null;
    const consistent = after === null ? current === undefined : current !== undefined && current.rev === after.rev;
    if (!consistent) {
      throw new UndoBlockedError('O registro foi alterado depois desta operação. Desfaça as operações posteriores primeiro.');
    }
    const before = h.before as BaseRecord | null;
    if (before) await table.put({ ...before, rev: (after?.rev ?? before.rev) + 1, updatedAt: nowIso() });
    else await table.delete(h.entityId!);
    await db.history.update(historyId, { undone: true });
  });
  events.emit('history:changed', { id: historyId });
}

export async function listHistory(opts: { entityType?: string; entityId?: string; limit?: number } = {}) {
  const db = getDb();
  const coll =
    opts.entityType && opts.entityId
      ? db.history.where('[entityType+entityId]').equals([opts.entityType, opts.entityId])
      : db.history.toCollection();
  const all = await coll.toArray();
  return all.sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0)).slice(0, opts.limit ?? 200);
}
