import type { ResolvedContent } from '@/core/packages/repository';
import type { CharacterAbility, CharacterSpell, ContentRef, InventoryItem } from '@/core/characters/types';
import { parseNumber } from '@/core/characters/systemRules';
import type { CharacterSupport } from '@/systems/types';
import { createId, normalizeSearch } from '@/shared/utilities/ids';

export const refOf = (rc: ResolvedContent): ContentRef => ({ uid: rc.uid, name: rc.title });

export function itemFromContent(rc: ResolvedContent, qty = 1): InventoryItem {
  const raw = (rc.data.mechanics?.fields ?? {}) as Record<string, string | number | boolean | string[]>;
  const fields: InventoryItem['fields'] = { ...raw };
  if (rc.data.tags?.length) fields.tags = rc.data.tags;
  const slots = parseNumber(String(raw.espacos ?? ''));
  return {
    id: createId(),
    uid: rc.uid,
    name: rc.title,
    kind: rc.type,
    qty,
    slots: Number.isFinite(slots) ? slots : 1,
    equipped: false,
    fields,
  };
}

export function customItem(name: string, qty = 1, slots = 1): InventoryItem {
  return { id: createId(), name, kind: 'outro', qty, slots, equipped: false };
}

export function abilityFromContent(rc: ResolvedContent, source?: string): CharacterAbility {
  return { id: createId(), uid: rc.uid, name: rc.title, source: source ?? rc.data.mechanics?.fields?.tipoPoder?.toString() ?? rc.type };
}

export function spellFromContent(rc: ResolvedContent, support?: CharacterSupport): CharacterSpell {
  return { id: createId(), uid: rc.uid, name: rc.title, circle: support?.spellCircle(rc.data) };
}

/** Procura um assunto pelo título (ex.: nome de poder concedido citado na divindade). */
export function findByTitle(contents: ResolvedContent[], type: string, title: string): ResolvedContent | undefined {
  const n = normalizeSearch(title.trim());
  return contents.find((c) => c.type === type && normalizeSearch(c.title) === n);
}
