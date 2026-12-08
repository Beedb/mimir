/**
 * Persistência de campanhas e sessões, vínculo e transferência de personagens.
 * Toda gravação passa pelo histórico (desfazer com dependências).
 */
import { z } from 'zod';
import { getDb } from '@/core/database/db';
import type { HistoryRecord } from '@/core/database/types';
import { deleteRecord, saveRecord } from '@/core/history/history';
import { getCharacter, normalizeCharacter, saveCharacter } from '@/core/characters/repository';
import type { CharacterRecord } from '@/core/characters/types';
import { createId, nowIso } from '@/shared/utilities/ids';
import {
  CAMPAIGN_FORMAT,
  CAMPAIGN_FORMAT_VERSION,
  CAMPAIGN_TABS,
  type CampaignLayout,
  type CampaignRecord,
  type CampaignThread,
  type SessionRecord,
  type Trajectory,
} from './types';

export const CAMPAIGNS_MODULE = 'campaigns';

type Draft<T> = Omit<T, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<CampaignRecord, 'createdAt' | 'updatedAt' | 'rev'>>;
export type CampaignDraft = Draft<CampaignRecord>;
export type SessionDraft = Draft<SessionRecord>;

export function defaultLayout(): CampaignLayout {
  return { tabs: CAMPAIGN_TABS.map((t) => ({ id: t.id })) };
}

/** Garante todas as abas conhecidas, na ordem salva, descartando ids desconhecidos. */
export function normalizeLayout(layout: Partial<CampaignLayout> | undefined): CampaignLayout {
  const known = new Set<string>(CAMPAIGN_TABS.map((t) => t.id));
  const seen = new Set<string>();
  const tabs: CampaignLayout['tabs'] = [];
  for (const t of layout?.tabs ?? []) {
    if (!known.has(t.id) || seen.has(t.id)) continue;
    seen.add(t.id);
    tabs.push({ id: t.id, ...(t.hidden ? { hidden: true } : {}), ...(t.label?.trim() ? { label: t.label.trim().slice(0, 60) } : {}) });
  }
  for (const t of CAMPAIGN_TABS) if (!seen.has(t.id)) tabs.push({ id: t.id });
  // A visão geral nunca some (é a página inicial da campanha).
  const v = tabs.find((t) => t.id === 'visao');
  if (v) delete v.hidden;
  return { tabs };
}

export function newCampaign(system: string, patch: Partial<CampaignDraft> = {}): CampaignDraft {
  return normalizeCampaign({ id: createId(), system, name: '', ...patch });
}

export function normalizeCampaign<T extends Partial<CampaignDraft>>(c: T): T & CampaignDraft {
  const out = {
    schemaVersion: 1,
    name: '',
    system: '',
    status: 'ativa',
    tagline: '',
    overview: '',
    participants: [],
    trajectories: [],
    threads: [],
    info: [],
    notes: '',
    ...c,
  } as T & CampaignDraft;
  out.layout = normalizeLayout(c.layout);
  out.threads = out.threads.map((t) => ({ ...t, sessionIds: t.sessionIds ?? [], relatedIds: t.relatedIds ?? [], npcIds: t.npcIds ?? [], status: t.status ?? 'aberta', text: t.text ?? '' }));
  return out;
}

export async function getCampaign(id: string): Promise<CampaignRecord | undefined> {
  const rec = (await getDb().campaigns.get(id)) as unknown as CampaignRecord | undefined;
  return rec ? (normalizeCampaign(rec) as CampaignRecord) : undefined;
}

export async function listCampaigns(): Promise<CampaignRecord[]> {
  const all = (await getDb().campaigns.toArray()) as unknown as CampaignRecord[];
  return all.map((c) => normalizeCampaign(c) as CampaignRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveCampaign(c: CampaignDraft, summary: string, action = 'editar'): Promise<CampaignRecord> {
  if (!c.name.trim()) throw new Error('A campanha precisa de um nome.');
  return saveRecord<CampaignRecord>('campaigns', normalizeCampaign(c), { module: CAMPAIGNS_MODULE, action, summary, entityType: 'campaigns' });
}

/**
 * Exclui a campanha e suas sessões e preparações. Personagens e NPCs não são
 * apagados: perdem o vínculo e continuam nas bibliotecas.
 */
export async function deleteCampaign(c: Pick<CampaignRecord, 'id' | 'name'>): Promise<void> {
  const db = getDb();
  const sessions = (await db.sessions.where('campaignId').equals(c.id).toArray()) as unknown as SessionRecord[];
  for (const s of sessions) await deleteRecord('sessions', s.id, { module: CAMPAIGNS_MODULE, action: 'excluir', summary: `Sessão "${s.title}" excluída com a campanha`, entityType: 'sessions' });
  const preps = await db.preparations.where('campaignId').equals(c.id).toArray();
  for (const p of preps) await deleteRecord('preparations', p.id, { module: CAMPAIGNS_MODULE, action: 'excluir', summary: 'Preparação excluída com a campanha', entityType: 'preparations' });
  const chars = (await db.characters.where('campaignId').equals(c.id).toArray()) as unknown as CharacterRecord[];
  for (const ch of chars) {
    const rest = { ...ch };
    delete rest.campaignId;
    await saveCharacter(rest, `Desvinculado da campanha "${c.name}" (excluída)`, 'desvincular');
  }
  const npcs = await db.npcs.where('campaignId').equals(c.id).toArray();
  for (const n of npcs) {
    const rest = { ...n } as Record<string, unknown>;
    delete rest.campaignId;
    await saveRecord('npcs', rest as never, { module: 'npcs', action: 'desvincular', summary: `NPC movido para a biblioteca pessoal (campanha "${c.name}" excluída)`, entityType: 'npcs' });
  }
  await deleteRecord('campaigns', c.id, { module: CAMPAIGNS_MODULE, action: 'excluir', summary: `Campanha "${c.name}" excluída`, entityType: 'campaigns' });
}

// ---------- Sessões ----------

export function normalizeSession<T extends Partial<SessionDraft>>(s: T): T & SessionDraft {
  return {
    schemaVersion: 1,
    number: 1,
    title: '',
    date: nowIso().slice(0, 10),
    status: 'planejada',
    summary: '',
    journal: '',
    notes: '',
    participantIds: [],
    characterIds: [],
    npcIds: [],
    rewards: '',
    ...s,
  } as T & SessionDraft;
}

export async function listSessions(campaignId: string): Promise<SessionRecord[]> {
  const all = (await getDb().sessions.where('campaignId').equals(campaignId).toArray()) as unknown as SessionRecord[];
  return all.map((s) => normalizeSession(s) as SessionRecord).sort((a, b) => a.number - b.number || a.date.localeCompare(b.date));
}

export async function getSession(id: string): Promise<SessionRecord | undefined> {
  const rec = (await getDb().sessions.get(id)) as unknown as SessionRecord | undefined;
  return rec ? (normalizeSession(rec) as SessionRecord) : undefined;
}

/** Nova sessão com o próximo número e os participantes ativos e personagens ativos já marcados. */
export async function newSession(campaign: CampaignRecord, patch: Partial<SessionDraft> = {}): Promise<SessionDraft> {
  const existing = await listSessions(campaign.id);
  const number = existing.reduce((m, s) => Math.max(m, s.number), 0) + 1;
  return normalizeSession({
    id: createId(),
    campaignId: campaign.id,
    number,
    title: `Sessão ${number}`,
    participantIds: campaign.participants.filter((p) => p.active).map((p) => p.id),
    characterIds: campaign.trajectories.filter((t) => t.status === 'ativo').map((t) => t.characterId),
    ...patch,
  });
}

export async function saveSession(s: SessionDraft, summary: string, action = 'editar'): Promise<SessionRecord> {
  return saveRecord<SessionRecord>('sessions', normalizeSession(s), { module: CAMPAIGNS_MODULE, action, summary, entityType: 'sessions' });
}

export async function deleteSession(s: Pick<SessionRecord, 'id' | 'title'>): Promise<void> {
  await deleteRecord('sessions', s.id, { module: CAMPAIGNS_MODULE, action: 'excluir', summary: `Sessão "${s.title}" excluída`, entityType: 'sessions' });
}

// ---------- Registros (pistas, missões, decisões…) ----------

export function newThread(patch: Partial<CampaignThread> & Pick<CampaignThread, 'kind' | 'title'>): CampaignThread {
  return { id: createId(), text: '', status: 'aberta', sessionIds: [], relatedIds: [], npcIds: [], createdAt: nowIso(), ...patch };
}

// ---------- Personagens ----------

/** Vincula uma ficha existente à campanha (a ficha continua sendo a fonte dos dados). */
export async function linkCharacter(campaign: CampaignRecord, characterId: string, participantId?: string): Promise<CampaignRecord> {
  const ch = await getCharacter(characterId);
  if (!ch) throw new Error('Personagem não encontrado.');
  if (ch.campaignId && ch.campaignId !== campaign.id) {
    const other = await getCampaign(ch.campaignId);
    if (other) throw new Error(`"${ch.name}" já está na campanha "${other.name}". Transfira por cópia ou desvincule antes.`);
  }
  if (ch.campaignId !== campaign.id) await saveCharacter({ ...ch, campaignId: campaign.id }, `Vinculado à campanha "${campaign.name}"`, 'vincular');
  const trajectories = campaign.trajectories.some((t) => t.characterId === ch.id)
    ? campaign.trajectories.map((t) => (t.characterId === ch.id ? { ...t, status: 'ativo' as const, ...(participantId ? { participantId } : {}) } : t))
    : [...campaign.trajectories, { characterId: ch.id, name: ch.name || 'Sem nome', participantId, status: 'ativo' as const, joinedAt: nowIso().slice(0, 10), notes: '' }];
  return saveCampaign({ ...campaign, trajectories }, `Personagem "${ch.name || 'sem nome'}" entrou na campanha`, 'vincular');
}

/** Remove o vínculo da ficha (a ficha não é apagada; a trajetória pode ser mantida como registro). */
export async function unlinkCharacter(campaign: CampaignRecord, characterId: string, keepTrajectory = true): Promise<CampaignRecord> {
  const ch = await getCharacter(characterId);
  if (ch && ch.campaignId === campaign.id) {
    const rest = { ...ch };
    delete rest.campaignId;
    await saveCharacter(rest, `Desvinculado da campanha "${campaign.name}"`, 'desvincular');
  }
  const trajectories = keepTrajectory
    ? campaign.trajectories.map((t) => (t.characterId === characterId ? { ...t, status: t.status === 'ativo' ? ('saiu' as const) : t.status } : t))
    : campaign.trajectories.filter((t) => t.characterId !== characterId);
  return saveCampaign({ ...campaign, trajectories }, `Personagem "${ch?.name ?? 'sem nome'}" saiu da campanha`, 'desvincular');
}

/** Partes de uma ficha que podem ser levadas numa transferência seletiva. */
export const TRANSFER_PARTS = [
  { id: 'construcao', label: 'Construção (raça, classes, atributos, perícias, nível e XP)', keys: ['race', 'raceVariant', 'origin', 'deity', 'subclass', 'keyAttributes', 'strikes', 'choices', 'experiences', 'classes', 'level', 'xp', 'progression', 'milestones', 'baseAttributes', 'attributeBonuses', 'attributeMethod', 'skills', 'exceptions'] },
  { id: 'habilidades', label: 'Habilidades, poderes e magias', keys: ['abilities', 'spells'] },
  { id: 'inventario', label: 'Inventário e dinheiro', keys: ['inventory', 'money'] },
  { id: 'estado', label: 'Estado atual (PV/PM, condições)', keys: ['resources', 'conditions'] },
  { id: 'ajustes', label: 'Modificadores e valores manuais', keys: ['modifiers', 'overrides'] },
  { id: 'historia', label: 'Aparência, história e notas', keys: ['appearance', 'story', 'notes', 'portrait', 'portraitImageId'] },
  { id: 'layout', label: 'Organização visual da ficha', keys: ['layout'] },
] as const;
export type TransferPart = (typeof TRANSFER_PARTS)[number]['id'];

/**
 * Transfere um personagem para outra campanha por CÓPIA (total ou seletiva).
 * A ficha de origem e a campanha de origem permanecem inalteradas.
 */
export async function transferCharacter(
  source: CharacterRecord,
  target: CampaignRecord,
  parts: TransferPart[] | 'total',
  opts: { name?: string; participantId?: string } = {},
): Promise<{ character: CharacterRecord; campaign: CampaignRecord }> {
  const keep = new Set<string>(['system', 'name', 'player', 'concept']);
  const selected = parts === 'total' ? TRANSFER_PARTS.map((p) => p.id) : parts;
  for (const p of TRANSFER_PARTS) if (selected.includes(p.id)) p.keys.forEach((k) => keep.add(k));
  const src = source as unknown as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const k of keep) if (src[k] !== undefined) picked[k] = structuredClone(src[k]);
  const draft = normalizeCharacter({ ...(picked as Partial<CharacterRecord>), id: createId(), kind: 'character', schemaVersion: 1, campaignId: target.id, name: opts.name ?? source.name } as CharacterRecord);
  const character = await saveCharacter(
    draft,
    `Cópia ${parts === 'total' ? 'total' : 'seletiva'} de "${source.name || 'sem nome'}" para a campanha "${target.name}"`,
    'transferir',
  );
  const trajectory: Trajectory = {
    characterId: character.id,
    name: character.name || 'Sem nome',
    participantId: opts.participantId,
    status: 'ativo',
    joinedAt: nowIso().slice(0, 10),
    notes: '',
    copiedFrom: { campaignId: source.campaignId, characterId: source.id },
  };
  const fresh = (await getCampaign(target.id)) ?? target;
  const campaign = await saveCampaign({ ...fresh, trajectories: [...fresh.trajectories, trajectory] }, `Personagem "${character.name || 'sem nome'}" transferido (cópia) para a campanha`, 'transferir');
  return { character, campaign };
}

// ---------- Histórico ----------

/** Histórico da campanha: a própria campanha, sessões, preparações, personagens e NPCs vinculados. */
export async function campaignHistory(campaignId: string, limit = 300): Promise<HistoryRecord[]> {
  const db = getDb();
  const campaign = await getCampaign(campaignId);
  const ids = new Set<string>([campaignId]);
  (await db.sessions.where('campaignId').equals(campaignId).primaryKeys()).forEach((k) => ids.add(String(k)));
  (await db.preparations.where('campaignId').equals(campaignId).primaryKeys()).forEach((k) => ids.add(String(k)));
  (await db.npcs.where('campaignId').equals(campaignId).primaryKeys()).forEach((k) => ids.add(String(k)));
  campaign?.trajectories.forEach((t) => ids.add(t.characterId));
  const rows = await db.history.where('entityId').anyOf([...ids]).toArray();
  return rows.sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0)).slice(0, limit);
}

// ---------- Exportação / importação ----------

export interface CampaignExport {
  format: typeof CAMPAIGN_FORMAT;
  formatVersion: number;
  exportedAt: string;
  campaign: CampaignRecord;
  sessions: SessionRecord[];
  preparations: unknown[];
  npcs: unknown[];
  characters: CharacterRecord[];
}

/** Pacote completo da campanha (para guardar ou levar a outro aparelho). */
export async function exportCampaign(id: string): Promise<CampaignExport> {
  const db = getDb();
  const campaign = await getCampaign(id);
  if (!campaign) throw new Error('Campanha não encontrada.');
  return {
    format: CAMPAIGN_FORMAT,
    formatVersion: CAMPAIGN_FORMAT_VERSION,
    exportedAt: nowIso(),
    campaign,
    sessions: await listSessions(id),
    preparations: await db.preparations.where('campaignId').equals(id).toArray(),
    npcs: await db.npcs.where('campaignId').equals(id).toArray(),
    characters: (await db.characters.where('campaignId').equals(id).toArray()) as unknown as CharacterRecord[],
  };
}

const zRecordList = z.array(z.record(z.string(), z.unknown())).max(5000);
const zExport = z.object({
  format: z.literal(CAMPAIGN_FORMAT),
  formatVersion: z.number().int().min(1).max(CAMPAIGN_FORMAT_VERSION),
  campaign: z
    .object({ id: z.string().max(100), name: z.string().min(1).max(300), system: z.string().min(1).max(80) })
    .passthrough(),
  sessions: zRecordList.default([]),
  preparations: zRecordList.default([]),
  npcs: zRecordList.default([]),
  characters: zRecordList.default([]),
});

export class CampaignImportError extends Error {}

const strip = (r: Record<string, unknown>) => {
  const o = { ...r };
  delete o.createdAt;
  delete o.updatedAt;
  delete o.rev;
  return o;
};

/**
 * Importa uma campanha exportada como NOVA campanha: todos os registros recebem
 * novos ids e as referências internas são reescritas (nada existente é sobrescrito).
 */
export async function importCampaign(raw: unknown): Promise<CampaignRecord> {
  const r = zExport.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new CampaignImportError(`Arquivo de campanha inválido${first ? `: ${first.path.join('.')} — ${first.message}` : '.'}`);
  }
  const data = r.data;
  const map = new Map<string, string>();
  const remap = (id: unknown) => (typeof id === 'string' ? (map.get(id) ?? id) : id);
  const fresh = (id: unknown) => {
    const n = createId();
    if (typeof id === 'string') map.set(id, n);
    return n;
  };
  const campaignId = fresh(data.campaign.id);
  data.sessions.forEach((s) => fresh(s.id));
  data.preparations.forEach((p) => fresh(p.id));
  data.npcs.forEach((n) => fresh(n.id));
  data.characters.forEach((c) => fresh(c.id));
  const remapList = (v: unknown) => (Array.isArray(v) ? v.map(remap) : []);

  for (const c of data.characters) {
    const ch = normalizeCharacter({ ...(strip(c) as Partial<CharacterRecord>), id: remap(c.id) as string, campaignId, kind: 'character' } as CharacterRecord);
    await saveCharacter(ch, `Personagem "${ch.name || 'sem nome'}" importado com a campanha`, 'importar');
  }
  for (const n of data.npcs) {
    const linked = n.linkedTo as { type?: string; id?: string } | undefined;
    await saveRecord('npcs', { ...strip(n), id: remap(n.id), campaignId, ...(linked?.type === 'npc' ? { linkedTo: { ...linked, id: remap(linked.id) } } : {}) } as never, {
      module: 'npcs',
      action: 'importar',
      summary: `NPC "${String(n.name ?? '')}" importado com a campanha`,
      entityType: 'npcs',
    });
  }
  for (const s of data.sessions) {
    await saveSession(
      normalizeSession({
        ...(strip(s) as Partial<SessionDraft>),
        id: remap(s.id) as string,
        campaignId,
        participantIds: remapList(s.participantIds) as string[],
        characterIds: remapList(s.characterIds) as string[],
        npcIds: remapList(s.npcIds) as string[],
        preparationId: remap(s.preparationId) as string | undefined,
      }),
      `Sessão "${String(s.title ?? '')}" importada`,
      'importar',
    );
  }
  for (const p of data.preparations) {
    await saveRecord('preparations', { ...strip(p), id: remap(p.id), campaignId, sessionId: remap(p.sessionId), npcIds: remapList(p.npcIds) } as never, {
      module: CAMPAIGNS_MODULE,
      action: 'importar',
      summary: 'Preparação importada com a campanha',
      entityType: 'preparations',
    });
  }
  const c = strip(data.campaign as Record<string, unknown>) as Partial<CampaignRecord>;
  const campaign = normalizeCampaign({
    ...c,
    id: campaignId,
    name: data.campaign.name,
    system: data.campaign.system,
    trajectories: (c.trajectories ?? []).map((t) => ({ ...t, characterId: remap(t.characterId) as string })),
    threads: (c.threads ?? []).map((t) => ({ ...t, sessionIds: remapList(t.sessionIds) as string[], npcIds: remapList(t.npcIds) as string[] })),
  } as CampaignDraft);
  return saveCampaign(campaign, `Campanha "${campaign.name}" importada`, 'importar');
}
