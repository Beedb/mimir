/**
 * Combates: gravação (com histórico), criação de combatentes a partir de fichas,
 * NPCs, assuntos de pacote ou livres, e sincronização de recursos com as fichas.
 */
import { getDb } from '@/core/database/db';
import { deleteRecord, saveRecord } from '@/core/history/history';
import { getCharacter, saveCharacter } from '@/core/characters/repository';
import type { CharacterRecord } from '@/core/characters/types';
import type { NpcDraft } from '@/core/npcs/repository';
import type { ResolvedContent } from '@/core/packages/repository';
import { resolveSystem } from '@/systems/registry';
import type { ComputedSheet } from '@/systems/types';
import { createId } from '@/shared/utilities/ids';
import type { Combatant, CombatRecord, CombatSide, CombatTracker, InitiativeMode } from './types';

export const COMBAT_MODULE = 'combat';

export type CombatDraft = Omit<CombatRecord, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<CombatRecord, 'createdAt' | 'updatedAt' | 'rev'>>;

export function defaultInitiativeMode(system: string): InitiativeMode {
  return resolveSystem(system).combat?.initiative ? 'rolagem' : 'livre';
}

export function normalizeCombat<T extends Partial<CombatDraft>>(c: T): T & CombatDraft {
  return {
    schemaVersion: 1,
    name: '',
    system: '',
    status: 'preparando',
    initiativeMode: 'livre',
    round: 0,
    turnIndex: 0,
    combatants: [],
    log: [],
    notes: '',
    ...c,
  } as T & CombatDraft;
}

export function newCombat(system: string, patch: Partial<CombatDraft> = {}): CombatDraft {
  return normalizeCombat({ id: createId(), system, initiativeMode: defaultInitiativeMode(system), ...patch });
}

export async function getCombat(id: string): Promise<CombatRecord | undefined> {
  const r = (await getDb().combats.get(id)) as unknown as CombatRecord | undefined;
  return r ? (normalizeCombat(r) as CombatRecord) : undefined;
}

export async function listCombats(filter: { campaignId?: string } = {}): Promise<CombatRecord[]> {
  const db = getDb();
  const rows = (filter.campaignId ? await db.combats.where('campaignId').equals(filter.campaignId).toArray() : await db.combats.toArray()) as unknown as CombatRecord[];
  return rows.map((c) => normalizeCombat(c) as CombatRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveCombat(c: CombatDraft, summary: string, action = 'editar'): Promise<CombatRecord> {
  if (!c.name.trim()) throw new Error('Dê um nome ao combate.');
  return saveRecord<CombatRecord>('combats', normalizeCombat(c), { module: COMBAT_MODULE, action, summary, entityType: 'combats' });
}

export async function deleteCombat(c: Pick<CombatRecord, 'id' | 'name'>): Promise<void> {
  await deleteRecord('combats', c.id, { module: COMBAT_MODULE, action: 'excluir', summary: `Combate "${c.name}" excluído`, entityType: 'combats' });
}

// ---------- Combatentes ----------

const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const m = String(v ?? '').match(/[-–+]?\s*\d+/);
  return m ? Number(m[0].replace(/[–\s]/g, (x) => (x === '–' ? '-' : ''))) : null;
};

/** Fórmula de iniciativa: dado do sistema + bônus (ex.: "1d20+5"). */
export function initiativeFormula(system: string, bonus: number | null): string {
  const roll = resolveSystem(system).combat?.initiative?.roll;
  if (!roll) return '';
  if (!bonus) return roll;
  return bonus > 0 ? `${roll}+${bonus}` : `${roll}${bonus}`;
}

function base(name: string, side: CombatSide, source: Combatant['source']): Combatant {
  return { id: createId(), name, side, source, initiativeFormula: '', initiative: null, trackers: [], effects: [], stats: [], defeated: false, hidden: false, notes: '' };
}

export function freeCombatant(system: string, name: string, side: CombatSide, trackers: { label: string; max: number | null }[] = []): Combatant {
  return {
    ...base(name, side, { type: 'livre' }),
    initiativeFormula: initiativeFormula(system, 0),
    trackers: trackers.map((t, i) => ({ key: `r${i}`, label: t.label, current: t.max ?? 0, max: t.max, temp: 0 })),
  };
}

/** Combatente a partir de estatísticas de criatura (NPC avançado ou assunto de pacote). */
function fromStats(system: string, name: string, side: CombatSide, source: Combatant['source'], stats: Record<string, unknown>): Combatant {
  const adapter = resolveSystem(system);
  const fields = adapter.entryTypes.find((t) => t.id === (adapter.creature?.type ?? 'ameaca'))?.fields ?? [];
  const label = (k: string) => fields.find((f) => f.key === k)?.label ?? k;
  const cfg = adapter.combat;
  const trackers: CombatTracker[] = [];
  for (const k of cfg?.trackers ?? []) {
    const v = num(stats[k]);
    if (v !== null) trackers.push({ key: k, label: label(k), current: v, max: v, temp: 0 });
  }
  const shown = (cfg?.stats ?? []).filter((k) => stats[k] !== undefined && stats[k] !== '').map((k) => ({ label: label(k), value: String(stats[k]) }));
  const bonusField = cfg?.initiative?.creatureField;
  return {
    ...base(name, side, source),
    initiativeFormula: initiativeFormula(system, bonusField ? num(stats[bonusField]) : null),
    trackers,
    stats: shown,
  };
}

export function combatantFromNpc(npc: NpcDraft, side: CombatSide): Combatant {
  return fromStats(npc.system, npc.name, side, { type: 'npc', id: npc.id }, npc.stats);
}

export function combatantFromContent(content: ResolvedContent, side: CombatSide, name = content.title): Combatant {
  const fields = content.data.mechanics?.fields ?? {};
  return fromStats(content.system, name, side, { type: 'conteudo', id: content.uid }, fields as Record<string, unknown>);
}

/** Combatente de um personagem: recursos e iniciativa da ficha calculada. */
export function combatantFromCharacter(c: CharacterRecord, sheet: ComputedSheet | null, sync: boolean): Combatant {
  const adapter = resolveSystem(c.system);
  const skill = adapter.combat?.initiative?.skill;
  const bonus = skill && sheet ? sheet.skills.find((s) => s.name.toLowerCase() === skill.toLowerCase())?.total ?? null : null;
  const trackers: CombatTracker[] = sheet
    ? sheet.resources.map((r) => ({ key: r.id, label: r.label, current: r.current, max: r.max, temp: r.temp }))
    : adapter.resources.map((r) => ({ key: r.id, label: r.label, current: c.resources[r.id]?.current ?? 0, max: null, temp: c.resources[r.id]?.temp ?? 0 }));
  const shown = (adapter.combat?.stats ?? [])
    .filter((k) => typeof sheet?.derived.values[k] === 'number')
    .map((k) => ({ label: adapter.derivedKeys.find((d) => d.key === k)?.label ?? k, value: String(sheet!.derived.values[k]) }));
  return {
    ...base(c.name, 'aliado', { type: 'personagem', id: c.id, sync }),
    initiativeFormula: initiativeFormula(c.system, bonus),
    trackers,
    stats: shown,
    effects: c.conditions.map((x) => ({ id: createId(), name: x.name, uid: x.uid, note: x.note })),
  };
}

/** Grava na ficha os recursos e condições de um combatente sincronizado. */
export async function syncToCharacter(cb: Combatant): Promise<boolean> {
  if (cb.source.type !== 'personagem' || !cb.source.sync) return false;
  const ch = await getCharacter(cb.source.id);
  if (!ch) return false;
  const resources = { ...ch.resources };
  for (const t of cb.trackers) if (resources[t.key] || ch.resources[t.key] === undefined) resources[t.key] = { current: t.current, temp: t.temp };
  const conditions = cb.effects.map((e) => ({ id: e.id, name: e.name, uid: e.uid, note: e.note }));
  const same = JSON.stringify(resources) === JSON.stringify(ch.resources) && JSON.stringify(conditions.map((x) => x.name)) === JSON.stringify(ch.conditions.map((x) => x.name));
  if (same) return false;
  await saveCharacter({ ...ch, resources, conditions }, `Recursos e condições de "${ch.name}" atualizados pelo combate`, 'combate');
  return true;
}
