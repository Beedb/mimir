/**
 * Persistência de personagens e modelos. Toda gravação passa pelo histórico
 * (desfazer com dependências); rolagens ficam registradas sem desfazer.
 */
import { z } from 'zod';
import { getDb } from '@/core/database/db';
import { deleteRecord, logOperation, saveRecord } from '@/core/history/history';
import type { RollResult } from '@/core/rules-engine';
import { resolveSystem } from '@/systems/registry';
import { createId, nowIso } from '@/shared/utilities/ids';
import { layoutFor, normalizeLayout } from './layout';
import { CHARACTER_FORMAT, CHARACTER_FORMAT_VERSION, type CharacterRecord } from './types';

export const CHARACTERS_MODULE = 'characters';

type Draft = Omit<CharacterRecord, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<CharacterRecord, 'createdAt' | 'updatedAt' | 'rev'>>;

/** Personagem vazio, com padrões do sistema. */
export function newCharacter(system: string, patch: Partial<Draft> = {}): Draft {
  const adapter = resolveSystem(system);
  const base = adapter.character?.defaultAttributeValue ?? 0;
  return normalizeCharacter({
    id: createId(),
    kind: 'character',
    schemaVersion: 1,
    system,
    name: '',
    level: 1,
    xp: 0,
    progression: 'nivel',
    milestones: [],
    classes: [],
    baseAttributes: Object.fromEntries(adapter.attributes.map((a) => [a.id, base])),
    attributeBonuses: {},
    attributeMethod: 'pontos',
    skills: {},
    abilities: [],
    spells: [],
    inventory: [],
    money: 0,
    resources: {},
    conditions: [],
    modifiers: [],
    overrides: {},
    exceptions: [],
    story: '',
    notes: '',
    layout: layoutFor('padrao', adapter.sheetBlocks),
    ...patch,
  });
}

/** Completa campos ausentes (registros antigos, importações). */
export function normalizeCharacter<T extends Partial<Draft>>(c: T): T & Draft {
  const adapter = resolveSystem(c.system ?? '');
  const out = {
    kind: 'character',
    schemaVersion: 1,
    name: '',
    level: 1,
    xp: 0,
    progression: 'nivel',
    milestones: [],
    classes: [],
    baseAttributes: {},
    attributeBonuses: {},
    attributeMethod: 'livre',
    skills: {},
    abilities: [],
    spells: [],
    inventory: [],
    money: 0,
    resources: {},
    conditions: [],
    modifiers: [],
    overrides: {},
    exceptions: [],
    story: '',
    notes: '',
    ...c,
  } as T & Draft;
  out.layout = normalizeLayout(c.layout, adapter.sheetBlocks);
  const sum = out.classes.reduce((s, cl) => s + cl.levels, 0);
  if (sum > 0) out.level = sum;
  return out;
}

export async function getCharacter(id: string): Promise<CharacterRecord | undefined> {
  const rec = (await getDb().characters.get(id)) as unknown as CharacterRecord | undefined;
  return rec ? (normalizeCharacter(rec) as CharacterRecord) : undefined;
}

export async function listCharacters(): Promise<CharacterRecord[]> {
  const all = (await getDb().characters.toArray()) as unknown as CharacterRecord[];
  return all.map((c) => normalizeCharacter(c) as CharacterRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveCharacter(c: Draft, summary: string, action = 'editar'): Promise<CharacterRecord> {
  const rec = normalizeCharacter(c);
  return saveRecord<CharacterRecord>('characters', rec, {
    module: CHARACTERS_MODULE,
    action,
    summary,
    entityType: 'characters',
  });
}

export async function deleteCharacter(c: Pick<CharacterRecord, 'id' | 'name' | 'kind'>): Promise<void> {
  await deleteRecord('characters', c.id, {
    module: CHARACTERS_MODULE,
    action: 'excluir',
    summary: `${c.kind === 'template' ? 'Modelo' : 'Personagem'} "${c.name || 'sem nome'}" excluído`,
    entityType: 'characters',
  });
}

/** Cópia independente (novo id). `kind` permite salvar como modelo ou criar a partir de modelo. */
export async function duplicateCharacter(c: CharacterRecord, opts: { kind?: CharacterRecord['kind']; name?: string } = {}): Promise<CharacterRecord> {
  const kind = opts.kind ?? c.kind;
  const copy: Draft = structuredClone({ ...c, id: createId(), kind, name: opts.name ?? `${c.name} (cópia)` });
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.rev;
  if (kind === 'template') {
    // Modelos guardam a construção, não o estado de jogo.
    copy.resources = {};
    copy.conditions = [];
  }
  const verb = opts.kind && opts.kind !== c.kind ? (kind === 'template' ? 'Modelo criado a partir de' : 'Personagem criado a partir do modelo') : 'Cópia de';
  return saveCharacter(copy, `${verb} "${c.name || 'sem nome'}"`, 'duplicar');
}

// ---------- Exportação / importação ----------

export interface CharacterExport {
  format: typeof CHARACTER_FORMAT;
  formatVersion: number;
  exportedAt: string;
  character: CharacterRecord;
}

export function exportCharacter(c: CharacterRecord): CharacterExport {
  return { format: CHARACTER_FORMAT, formatVersion: CHARACTER_FORMAT_VERSION, exportedAt: nowIso(), character: c };
}

const zNum = z.number().finite();
const zRef = z.object({ uid: z.string().max(250), name: z.string().max(300) });
const zCharacter = z
  .object({
    kind: z.enum(['character', 'template']).default('character'),
    system: z.string().min(1).max(80),
    name: z.string().max(200),
    player: z.string().max(200).optional(),
    concept: z.string().max(500).optional(),
    portrait: z.string().max(3_000_000).regex(/^data:image\//).optional(),
    portraitImageId: z.string().max(100).optional(),
    level: z.number().int().min(0).max(100).default(1),
    xp: zNum.default(0),
    progression: z.enum(['nivel', 'xp', 'marcos']).default('nivel'),
    milestones: z.array(z.object({ id: z.string(), text: z.string().max(1000), at: z.string() })).max(500).default([]),
    race: zRef.optional(),
    raceVariant: z.number().int().min(0).max(20).optional(),
    origin: zRef.optional(),
    deity: zRef.optional(),
    subclass: zRef.optional(),
    keyAttributes: z.record(z.string(), z.string().max(20)).optional(),
    strikes: z.record(z.string().max(100), z.object({ itemId: z.string().max(200).optional(), effects: z.record(z.string().max(60), zNum), spellId: z.string().max(200).optional() })).optional(),
    choices: z.record(z.string().max(60), z.array(z.string().max(60)).max(30)).optional(),
    experiences: z.array(z.object({ id: z.string(), name: z.string().max(300), value: zNum })).max(100).optional(),
    classes: z.array(zRef.extend({ levels: z.number().int().min(1).max(100) })).max(20).default([]),
    baseAttributes: z.record(z.string(), zNum).default({}),
    attributeBonuses: z.record(z.string(), zNum).default({}),
    attributeMethod: z.enum(['pontos', 'rolagem', 'livre']).default('livre'),
    skills: z.record(z.string(), z.object({ trained: z.boolean(), other: zNum.optional() })).default({}),
    abilities: z.array(z.object({ id: z.string(), uid: z.string().optional(), name: z.string().max(300), source: z.string().max(200).optional(), level: z.number().optional(), notes: z.string().max(5000).optional() })).max(500).default([]),
    spells: z.array(z.object({ id: z.string(), uid: z.string().optional(), name: z.string().max(300), circle: z.number().optional(), notes: z.string().max(5000).optional(), marks: z.array(z.string().max(60)).max(20).optional() })).max(500).default([]),
    inventory: z
      .array(
        z.object({
          id: z.string(),
          uid: z.string().optional(),
          name: z.string().max(300),
          kind: z.string().max(60),
          qty: zNum,
          slots: zNum,
          equipped: z.boolean(),
          charges: zNum.nullable().optional(),
          durability: z.string().max(200).optional(),
          notes: z.string().max(5000).optional(),
          fields: z.record(z.string(), z.union([z.string().max(5000), z.number(), z.boolean(), z.array(z.string().max(500))])).optional(),
        }),
      )
      .max(1000)
      .default([]),
    money: zNum.default(0),
    resources: z.record(z.string(), z.object({ current: zNum, temp: zNum })).default({}),
    conditions: z.array(z.object({ id: z.string(), name: z.string().max(200), uid: z.string().optional(), note: z.string().max(1000).optional() })).max(100).default([]),
    modifiers: z
      .array(z.object({ id: z.string(), target: z.string().max(120), op: z.enum(['add', 'mul', 'set', 'min', 'max']), value: z.string().max(500), condition: z.string().max(500).optional(), source: z.string().max(200) }))
      .max(200)
      .default([]),
    overrides: z.record(z.string(), zNum).default({}),
    situations: z.record(z.string().max(120), zNum).optional(),
    exceptions: z.array(z.string().max(300)).max(500).default([]),
    appearance: z.string().max(20000).optional(),
    story: z.string().max(200000).default(''),
    notes: z.string().max(200000).default(''),
    layout: z
      .object({
        template: z.enum(['padrao', 'combate', 'exploracao', 'consulta', 'personalizado']),
        blocks: z.array(z.object({ id: z.string(), hidden: z.boolean().optional(), size: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(6)]) })).max(50),
      })
      .optional(),
  })
  .passthrough();

const zExport = z.object({ format: z.literal(CHARACTER_FORMAT), formatVersion: z.number().int().min(1).max(CHARACTER_FORMAT_VERSION), character: zCharacter });

export class CharacterImportError extends Error {}

/** Valida um arquivo exportado e devolve um rascunho com novo id (não grava). */
export function parseCharacterFile(raw: unknown): Draft {
  const r = zExport.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new CharacterImportError(`Arquivo de personagem inválido${first ? `: ${first.path.join('.')} — ${first.message}` : '.'}`);
  }
  const c = r.data.character as Record<string, unknown>;
  const clean = { ...c };
  for (const k of ['id', 'createdAt', 'updatedAt', 'rev', 'campaignId']) delete clean[k];
  return normalizeCharacter({ ...(clean as Partial<Draft>), id: createId(), schemaVersion: 1 } as Draft);
}

export async function importCharacter(raw: unknown): Promise<CharacterRecord> {
  const draft = parseCharacterFile(raw);
  return saveCharacter(draft, `${draft.kind === 'template' ? 'Modelo' : 'Personagem'} "${draft.name || 'sem nome'}" importado`, 'importar');
}

// ---------- Rolagens ----------

export async function logRoll(c: Pick<CharacterRecord, 'id' | 'name'>, roll: RollResult): Promise<void> {
  const dice = roll.dice.map((d) => `${d.text}: [${d.rolls.join(', ')}]`).join(' ');
  await logOperation({
    module: CHARACTERS_MODULE,
    action: 'rolagem',
    summary: `${c.name || 'Personagem'} — ${roll.label ? `${roll.label}: ` : ''}${roll.total} (${roll.formula}${dice ? `; ${dice}` : ''})`,
    entityType: 'characters',
    entityId: c.id,
    data: roll,
  });
}
