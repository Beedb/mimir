/**
 * Modelos visuais da ficha. Mudam só a disposição dos blocos — nunca regras ou cálculos.
 */
import type { SheetBlockDef } from '@/systems/types';
import type { SheetLayout, SheetLayoutBlock, SheetTemplate } from './types';

type Kind = SheetBlockDef['kind'];

const PRESETS: Record<Exclude<SheetTemplate, 'personalizado'>, { order: Kind[]; hidden: Kind[]; sizes: Partial<Record<Kind, SheetLayoutBlock['size']>> }> = {
  padrao: {
    order: ['identity', 'attributes', 'combat', 'skills', 'inventory', 'abilities', 'spells', 'story', 'notes', 'custom'],
    hidden: [],
    sizes: { identity: 6, attributes: 2, combat: 4, skills: 3, inventory: 3, abilities: 3, spells: 3, story: 3, notes: 3 },
  },
  combate: {
    order: ['combat', 'attributes', 'skills', 'abilities', 'spells', 'inventory', 'identity', 'story', 'notes', 'custom'],
    hidden: ['story', 'notes', 'identity'],
    sizes: { combat: 4, attributes: 2, skills: 3, abilities: 3, spells: 3, inventory: 3 },
  },
  exploracao: {
    order: ['skills', 'inventory', 'attributes', 'abilities', 'combat', 'spells', 'notes', 'identity', 'story', 'custom'],
    hidden: ['story', 'identity'],
    sizes: { skills: 3, inventory: 3, attributes: 2, abilities: 4, combat: 3, spells: 3, notes: 3 },
  },
  consulta: {
    order: ['identity', 'combat', 'attributes', 'skills', 'abilities', 'spells', 'inventory', 'story', 'notes', 'custom'],
    hidden: ['inventory', 'story', 'notes', 'spells'],
    sizes: { identity: 6, combat: 3, attributes: 3, skills: 3, abilities: 3 },
  },
};

export const TEMPLATE_LABEL: Record<SheetTemplate, string> = {
  padrao: 'Padrão',
  combate: 'Combate',
  exploracao: 'Exploração',
  consulta: 'Consulta rápida',
  personalizado: 'Personalizado',
};

export function layoutFor(template: SheetTemplate, blocks: SheetBlockDef[], current?: SheetLayout): SheetLayout {
  if (template === 'personalizado') return { template, blocks: normalizeLayout(current, blocks).blocks };
  const p = PRESETS[template];
  const rank = (b: SheetBlockDef) => {
    const i = p.order.indexOf(b.kind);
    return i === -1 ? 99 : i;
  };
  const sorted = [...blocks].sort((a, b) => rank(a) - rank(b));
  return {
    template,
    blocks: sorted.map((b) => ({ id: b.id, hidden: p.hidden.includes(b.kind) || undefined, size: p.sizes[b.kind] ?? 3 })),
  };
}

/** Garante que o layout salvo contenha exatamente os blocos do sistema. */
export function normalizeLayout(layout: SheetLayout | undefined, blocks: SheetBlockDef[]): SheetLayout {
  if (!layout?.blocks?.length) return layoutFor('padrao', blocks);
  const ids = new Set(blocks.map((b) => b.id));
  const kept = layout.blocks.filter((b) => ids.has(b.id));
  const missing = blocks.filter((b) => !kept.some((k) => k.id === b.id)).map((b) => ({ id: b.id, size: 3 as const }));
  return { template: layout.template, blocks: [...kept, ...missing] };
}
