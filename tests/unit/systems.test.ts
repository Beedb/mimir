import { describe, expect, it } from 'vitest';
import { creatureOf, entryTypeOf, getSystem, listSystems } from '@/systems/registry';

describe('registro de sistemas', () => {
  it('registra Daggerheart como sistema ativo, sem duplicar', () => {
    const dh = getSystem('daggerheart');
    expect(dh?.status).toBe('ativo');
    expect(listSystems().filter((s) => s.id === 'daggerheart')).toHaveLength(1);
  });

  it('categorias padrão de Daggerheart apontam para pais existentes', () => {
    const cats = getSystem('daggerheart')!.defaultCategories;
    const ids = new Set(cats.map((c) => c.id));
    expect(ids.size).toBe(cats.length);
    for (const c of cats) if (c.parent) expect(ids.has(c.parent)).toBe(true);
    for (const t of getSystem('daggerheart')!.entryTypes) expect(ids.has(t.defaultCategory ?? '')).toBe(true);
  });

  it('criatura de cada sistema', () => {
    expect(creatureOf('tormenta20')).toMatchObject({ type: 'ameaca', levelField: 'nd', levelLabel: 'ND' });
    expect(creatureOf('daggerheart')).toMatchObject({ type: 'adversario', levelField: 'patamar', levelLabel: 'Patamar' });
    expect(entryTypeOf('daggerheart', 'adversario')?.fields.some((f) => f.key === 'patamar')).toBe(true);
    expect(creatureOf('sistema-desconhecido').type).toBe('ameaca');
  });
});
