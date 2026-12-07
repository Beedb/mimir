/**
 * Registro de sistemas. Para adicionar um sistema: crie `src/systems/<id>/adapter.ts`
 * implementando `SystemAdapter` e inclua-o em `adapters` abaixo.
 */
import { daggerheart } from './daggerheart/adapter';
import { tormenta20 } from './tormenta20/adapter';
import type { EntryTypeDef, SystemAdapter } from './types';

const adapters: SystemAdapter[] = [tormenta20, daggerheart];
const byId = new Map(adapters.map((a) => [a.id, a]));

/** Sistemas conhecidos, em ordem alfabética. */
export function listSystems(): SystemAdapter[] {
  return [...adapters].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function getSystem(id: string): SystemAdapter | undefined {
  return byId.get(id);
}

/** Adaptador genérico para pacotes de sistemas sem adaptador. */
export function fallbackSystem(id: string): SystemAdapter {
  return {
    id,
    name: id,
    shortName: id,
    description: 'Sistema sem adaptador instalado.',
    status: 'planejado',
    accent: 'var(--color-silver)',
    entryTypes: [],
    defaultCategories: [],
    attributes: [],
    resources: [],
    derivedKeys: [],
    sheetBlocks: [],
  };
}

export function resolveSystem(id: string): SystemAdapter {
  return getSystem(id) ?? fallbackSystem(id);
}

export function entryTypeOf(system: string, type: string): EntryTypeDef | undefined {
  return getSystem(system)?.entryTypes.find((t) => t.id === type);
}

/** Criaturas do sistema (padrão: tipo "ameaca", campo "nd"). */
export function creatureOf(system: string): { type: string; levelField: string; levelLabel: string; kindField?: string } {
  const c = getSystem(system)?.creature;
  return { type: c?.type ?? 'ameaca', levelField: c?.levelField ?? 'nd', levelLabel: c?.levelLabel ?? 'ND', kindField: c?.kindField };
}

export function entryTypeLabel(system: string, type: string): string {
  return entryTypeOf(system, type)?.label ?? type;
}
