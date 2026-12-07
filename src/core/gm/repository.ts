/**
 * Persistência das ferramentas do mestre: preparações, listas aleatórias e
 * resultados salvos de geradores. Tudo com histórico e desfazer.
 */
import { z } from 'zod';
import { getDb } from '@/core/database/db';
import { deleteRecord, saveRecord } from '@/core/history/history';
import { createId, nowIso } from '@/shared/utilities/ids';
import type { GeneratedRecord, ListKind, PreparationRecord, RandomListRecord } from './types';

export const GM_MODULE = 'gm-tools';

type Draft<T extends { createdAt: string; updatedAt: string; rev: number }> = Omit<T, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<T, 'createdAt' | 'updatedAt' | 'rev'>>;
export type PrepDraft = Draft<PreparationRecord>;
export type ListDraft = Draft<RandomListRecord>;
export type GeneratedDraft = Draft<GeneratedRecord>;

// ---------- Preparações ----------

export function normalizePrep<T extends Partial<PrepDraft>>(p: T): T & PrepDraft {
  return { schemaVersion: 1, title: '', status: 'rascunho', content: '', agenda: [], events: [], npcIds: [], encounters: [], keyInfo: [], ...p } as T & PrepDraft;
}

export function newPrep(patch: Partial<PrepDraft> = {}): PrepDraft {
  return normalizePrep({ id: createId(), title: 'Nova preparação', ...patch });
}

export async function getPrep(id: string): Promise<PreparationRecord | undefined> {
  const r = (await getDb().preparations.get(id)) as unknown as PreparationRecord | undefined;
  return r ? (normalizePrep(r) as PreparationRecord) : undefined;
}

export async function listPreps(campaignId?: string): Promise<PreparationRecord[]> {
  const db = getDb();
  const rows = (campaignId ? await db.preparations.where('campaignId').equals(campaignId).toArray() : await db.preparations.toArray()) as unknown as PreparationRecord[];
  return rows.map((p) => normalizePrep(p) as PreparationRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function savePrep(p: PrepDraft, summary: string, action = 'editar'): Promise<PreparationRecord> {
  if (!p.title.trim()) throw new Error('Dê um título à preparação.');
  return saveRecord<PreparationRecord>('preparations', normalizePrep(p), { module: GM_MODULE, action, summary, entityType: 'preparations' });
}

export async function deletePrep(p: Pick<PreparationRecord, 'id' | 'title'>): Promise<void> {
  await deleteRecord('preparations', p.id, { module: GM_MODULE, action: 'excluir', summary: `Preparação "${p.title}" excluída`, entityType: 'preparations' });
}

// ---------- Listas ----------

export function normalizeList<T extends Partial<ListDraft>>(l: T): T & ListDraft {
  return { schemaVersion: 1, name: '', kind: 'outros', description: '', items: [], ...l } as T & ListDraft;
}

export function newList(kind: ListKind, patch: Partial<ListDraft> = {}): ListDraft {
  return normalizeList({ id: createId(), kind, ...patch });
}

export async function listLists(): Promise<RandomListRecord[]> {
  const rows = (await getDb().randomLists.toArray()) as unknown as RandomListRecord[];
  return rows.map((l) => normalizeList(l) as RandomListRecord).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function saveList(l: ListDraft, summary: string, action = 'editar'): Promise<RandomListRecord> {
  if (!l.name.trim()) throw new Error('Dê um nome à lista.');
  return saveRecord<RandomListRecord>('randomLists', normalizeList(l), { module: GM_MODULE, action, summary, entityType: 'randomLists' });
}

export async function deleteList(l: Pick<RandomListRecord, 'id' | 'name'>): Promise<void> {
  await deleteRecord('randomLists', l.id, { module: GM_MODULE, action: 'excluir', summary: `Lista "${l.name}" excluída`, entityType: 'randomLists' });
}

export const LIST_FORMAT = 'mimir.lists';

export function exportLists(lists: RandomListRecord[]) {
  return { format: LIST_FORMAT, formatVersion: 1, exportedAt: nowIso(), lists };
}

const zLists = z.object({
  format: z.literal(LIST_FORMAT),
  formatVersion: z.literal(1),
  lists: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        kind: z.enum(['nomes', 'eventos', 'ocorrencias', 'missoes', 'ganchos', 'tracos', 'lugares', 'outros']).catch('outros'),
        system: z.string().max(80).optional(),
        description: z.string().max(5000).default(''),
        items: z.array(z.object({ text: z.string().max(2000), weight: z.number().finite().min(0).max(10000).default(1) })).max(5000),
      }),
    )
    .max(500),
});

/** Importa listas compartilhadas como novas listas. */
export async function importLists(raw: unknown): Promise<RandomListRecord[]> {
  const r = zLists.safeParse(raw);
  if (!r.success) throw new Error(`Arquivo de listas inválido: ${r.error.issues[0]?.message ?? ''}`);
  const out: RandomListRecord[] = [];
  for (const l of r.data.lists) {
    out.push(await saveList(newList(l.kind, { ...l, items: l.items.map((i) => ({ id: createId(), text: i.text, weight: i.weight })) }), `Lista "${l.name}" importada`, 'importar'));
  }
  return out;
}

// ---------- Resultados salvos ----------

export async function saveGenerated(g: Omit<GeneratedDraft, 'id' | 'schemaVersion'> & { id?: string }): Promise<GeneratedRecord> {
  const rec = { schemaVersion: 1 as const, ...g, tags: g.tags ?? [], id: g.id ?? createId() };
  return saveRecord<GeneratedRecord>('generated', rec, { module: GM_MODULE, action: g.id ? 'editar' : 'salvar', summary: `Resultado salvo: ${g.title}`, entityType: 'generated' });
}

export async function listGenerated(campaignId?: string): Promise<GeneratedRecord[]> {
  const db = getDb();
  const rows = (campaignId ? await db.generated.where('campaignId').equals(campaignId).toArray() : await db.generated.toArray()) as unknown as GeneratedRecord[];
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteGenerated(g: Pick<GeneratedRecord, 'id' | 'title'>): Promise<void> {
  await deleteRecord('generated', g.id, { module: GM_MODULE, action: 'excluir', summary: `Resultado "${g.title}" excluído`, entityType: 'generated' });
}
