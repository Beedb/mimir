/**
 * NPCs e inimigos: biblioteca pessoal, por campanha, cópia ou vínculo com o
 * original (outro NPC ou assunto de pacote), exportação/importação para compartilhar.
 */
import { z } from 'zod';
import { getDb } from '@/core/database/db';
import { deleteRecord, saveRecord } from '@/core/history/history';
import type { ResolvedContent } from '@/core/packages/repository';
import { createId, nowIso } from '@/shared/utilities/ids';
import { NPC_FORMAT, NPC_FORMAT_VERSION, NPC_KIND_LABEL, type NpcKind, type NpcRecord } from './types';

export const NPCS_MODULE = 'npcs';

export type NpcDraft = Omit<NpcRecord, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<NpcRecord, 'createdAt' | 'updatedAt' | 'rev'>>;

export function normalizeNpc<T extends Partial<NpcDraft>>(n: T): T & NpcDraft {
  return {
    schemaVersion: 1,
    kind: 'npc',
    mode: 'simples',
    system: '',
    name: '',
    concept: '',
    role: '',
    attitude: '',
    location: '',
    tags: [],
    description: '',
    notes: '',
    stats: {},
    abilities: [],
    ...n,
  } as T & NpcDraft;
}

export function newNpc(system: string, kind: NpcKind, patch: Partial<NpcDraft> = {}): NpcDraft {
  return normalizeNpc({ id: createId(), system, kind, ...patch });
}

export async function getNpc(id: string): Promise<NpcRecord | undefined> {
  const r = (await getDb().npcs.get(id)) as unknown as NpcRecord | undefined;
  return r ? (normalizeNpc(r) as NpcRecord) : undefined;
}

export async function listNpcs(filter: { campaignId?: string | null; kind?: NpcKind } = {}): Promise<NpcRecord[]> {
  const db = getDb();
  const rows = (filter.campaignId ? await db.npcs.where('campaignId').equals(filter.campaignId).toArray() : await db.npcs.toArray()) as unknown as NpcRecord[];
  return rows
    .map((n) => normalizeNpc(n) as NpcRecord)
    .filter((n) => (filter.campaignId === null ? !n.campaignId : true) && (!filter.kind || n.kind === filter.kind))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export async function saveNpc(n: NpcDraft, summary: string, action = 'editar'): Promise<NpcRecord> {
  if (!n.name.trim()) throw new Error('Dê um nome ao NPC.');
  return saveRecord<NpcRecord>('npcs', normalizeNpc(n), { module: NPCS_MODULE, action, summary, entityType: 'npcs' });
}

export async function deleteNpc(n: Pick<NpcRecord, 'id' | 'name' | 'kind'>): Promise<void> {
  const db = getDb();
  const links = ((await db.npcs.toArray()) as unknown as NpcRecord[]).filter((x) => x.linkedTo?.type === 'npc' && x.linkedTo.id === n.id);
  if (links.length) throw new Error(`Há ${links.length} vínculo(s) com este registro. Desvincule-os (transformando em cópias) antes de excluir.`);
  await deleteRecord('npcs', n.id, { module: NPCS_MODULE, action: 'excluir', summary: `${NPC_KIND_LABEL[n.kind]} "${n.name}" excluído`, entityType: 'npcs' });
}

/** Campos de dados (o que um vínculo exibe do original). */
const DATA_KEYS = ['mode', 'system', 'name', 'concept', 'role', 'attitude', 'location', 'tags', 'description', 'portrait', 'portraitImageId', 'stats', 'abilities', 'kind'] as const;

/** Copia um NPC: cópia independente ou vínculo (que exibe os dados do original). */
export async function copyNpc(original: NpcRecord, opts: { mode: 'copia' | 'vinculo'; campaignId?: string; name?: string }): Promise<NpcRecord> {
  if (opts.mode === 'vinculo') {
    const root = original.linkedTo?.type === 'npc' ? original.linkedTo : { type: 'npc' as const, id: original.id };
    return saveNpc(
      newNpc(original.system, original.kind, { name: original.name, campaignId: opts.campaignId, linkedTo: root }),
      `Vínculo com "${original.name}" criado`,
      'vincular',
    );
  }
  const src = original as unknown as Record<string, unknown>;
  const data: Partial<NpcDraft> = {};
  for (const k of DATA_KEYS) if (src[k] !== undefined) (data as Record<string, unknown>)[k] = structuredClone(src[k]);
  return saveNpc(
    newNpc(original.system, original.kind, { ...data, name: opts.name ?? original.name, campaignId: opts.campaignId, copiedFrom: { type: 'npc', id: original.id, title: original.name } }),
    `Cópia de "${original.name}"`,
    'duplicar',
  );
}

/** Converte um assunto de pacote (ex.: ameaça) em NPC/inimigo — cópia ou vínculo. */
export async function npcFromContent(
  content: ResolvedContent,
  opts: { mode: 'copia' | 'vinculo'; kind: NpcKind; campaignId?: string; statKeys: string[] },
): Promise<NpcRecord> {
  if (opts.mode === 'vinculo') {
    return saveNpc(newNpc(content.system, opts.kind, { name: content.title, mode: 'avancada', campaignId: opts.campaignId, linkedTo: { type: 'conteudo', id: content.uid } }), `Vínculo com "${content.title}" (pacote) criado`, 'vincular');
  }
  return saveNpc(contentToNpc(content, opts), `"${content.title}" copiado do pacote`, 'duplicar');
}

/** Dados de um assunto de pacote como NPC (sem gravar). */
export function contentToNpc(content: ResolvedContent, opts: { kind: NpcKind; campaignId?: string; statKeys: string[] }): NpcDraft {
  const fields = content.data.mechanics?.fields ?? {};
  const stats: Record<string, string | number> = {};
  for (const k of opts.statKeys) {
    const v = fields[k];
    if (typeof v === 'string' || typeof v === 'number') stats[k] = v;
    else if (Array.isArray(v)) stats[k] = v.join(', ');
  }
  const sections = content.data.sections ?? [];
  const flat = (secs: typeof sections): string =>
    secs.map((s) => [s.title ? `### ${s.title}` : '', s.content ?? '', s.sections ? flat(s.sections as typeof sections) : ''].filter(Boolean).join('\n\n')).join('\n\n');
  return newNpc(content.system, opts.kind, {
    name: content.title,
    mode: Object.keys(stats).length ? 'avancada' : 'simples',
    campaignId: opts.campaignId,
    concept: '',
    tags: [...(content.data.tags ?? [])],
    description: [content.data.summary ?? '', flat(sections)].filter(Boolean).join('\n\n'),
    stats,
    copiedFrom: { type: 'conteudo', id: content.uid, title: content.title },
  });
}

/** Transforma um vínculo em cópia independente (dados atuais do original). */
export async function unlinkNpc(n: NpcRecord, resolved: NpcDraft): Promise<NpcRecord> {
  const src = resolved as unknown as Record<string, unknown>;
  const data: Partial<NpcDraft> = {};
  for (const k of DATA_KEYS) if (src[k] !== undefined) (data as Record<string, unknown>)[k] = structuredClone(src[k]);
  const next: NpcDraft = { ...n, ...data, notes: n.notes, copiedFrom: n.linkedTo ? { ...n.linkedTo, title: resolved.name } : n.copiedFrom };
  delete next.linkedTo;
  return saveNpc(next, `"${n.name}" desvinculado do original (agora é cópia independente)`, 'desvincular');
}

/**
 * Dados efetivos de um NPC: para vínculos, os dados do original com as notas e a
 * campanha locais. `contentResolver` resolve assuntos de pacote.
 */
export async function resolveNpc(n: NpcRecord, contentResolver: (uid: string) => Promise<ResolvedContent | undefined>, statKeys: string[]): Promise<{ npc: NpcDraft; broken: boolean }> {
  if (!n.linkedTo) return { npc: n, broken: false };
  if (n.linkedTo.type === 'npc') {
    const orig = await getNpc(n.linkedTo.id);
    if (!orig) return { npc: n, broken: true };
    return { npc: { ...orig, id: n.id, campaignId: n.campaignId, notes: n.notes, linkedTo: n.linkedTo }, broken: false };
  }
  const c = await contentResolver(n.linkedTo.id);
  if (!c) return { npc: n, broken: true };
  const d = contentToNpc(c, { kind: n.kind, campaignId: n.campaignId, statKeys });
  return { npc: { ...d, id: n.id, notes: n.notes, linkedTo: n.linkedTo, copiedFrom: undefined }, broken: false };
}

// ---------- Compartilhar ----------

export interface NpcExport {
  format: typeof NPC_FORMAT;
  formatVersion: number;
  exportedAt: string;
  npcs: NpcRecord[];
}

export function exportNpcs(list: NpcRecord[]): NpcExport {
  return { format: NPC_FORMAT, formatVersion: NPC_FORMAT_VERSION, exportedAt: nowIso(), npcs: list };
}

const zNpc = z
  .object({
    kind: z.enum(['npc', 'inimigo']),
    mode: z.enum(['simples', 'avancada']).default('simples'),
    system: z.string().min(1).max(80),
    name: z.string().min(1).max(200),
    concept: z.string().max(2000).default(''),
    role: z.string().max(300).default(''),
    attitude: z.string().max(300).default(''),
    location: z.string().max(300).default(''),
    tags: z.array(z.string().max(80)).max(50).default([]),
    description: z.string().max(200000).default(''),
    notes: z.string().max(200000).default(''),
    portrait: z.string().max(3_000_000).regex(/^data:image\//).optional(),
    portraitImageId: z.string().max(100).optional(),
    stats: z.record(z.string().max(80), z.union([z.string().max(5000), z.number().finite()])).default({}),
    abilities: z.array(z.object({ id: z.string().max(100), name: z.string().max(300), text: z.string().max(20000) })).max(200).default([]),
  })
  .passthrough();
const zNpcExport = z.object({ format: z.literal(NPC_FORMAT), formatVersion: z.number().int().min(1).max(NPC_FORMAT_VERSION), npcs: z.array(zNpc).max(2000) });

export class NpcImportError extends Error {}

/** Importa NPCs compartilhados como cópias independentes na biblioteca pessoal (ou na campanha indicada). */
export async function importNpcs(raw: unknown, campaignId?: string): Promise<NpcRecord[]> {
  const r = zNpcExport.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new NpcImportError(`Arquivo de NPCs inválido${first ? `: ${first.path.join('.')} — ${first.message}` : '.'}`);
  }
  const out: NpcRecord[] = [];
  for (const n of r.data.npcs) {
    const clean = { ...n } as Record<string, unknown>;
    for (const k of ['id', 'createdAt', 'updatedAt', 'rev', 'campaignId', 'linkedTo']) delete clean[k];
    out.push(await saveNpc(normalizeNpc({ ...(clean as Partial<NpcDraft>), id: createId(), campaignId }), `${NPC_KIND_LABEL[n.kind]} "${n.name}" importado`, 'importar'));
  }
  return out;
}
