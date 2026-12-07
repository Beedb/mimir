// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from '../helpers';
import * as E from '@/core/combat/engine';
import { defaultInitiativeMode, deleteCombat, freeCombatant, getCombat, initiativeFormula, listCombats, newCombat, saveCombat } from '@/core/combat/repository';
import type { CombatRecord } from '@/core/combat/types';

beforeEach(async () => {
  await freshDb();
});

function sample(): CombatRecord {
  const c = newCombat('tormenta20', { name: 'Teste' });
  const a = { ...freeCombatant('tormenta20', 'Alfa', 'aliado', [{ label: 'PV', max: 10 }]), initiative: 12 };
  const b = { ...freeCombatant('tormenta20', 'Beta', 'inimigo', [{ label: 'PV', max: 8 }]), initiative: 18 };
  const g = { ...freeCombatant('tormenta20', 'Gama', 'inimigo'), initiative: null };
  return { ...c, combatants: [a, b, g], createdAt: '', updatedAt: '', rev: 1 } as CombatRecord;
}

describe('motor de combate', () => {
  it('ordena por iniciativa, sem valor por último', () => {
    expect(E.sortByInitiative(sample().combatants).map((x) => x.name)).toEqual(['Beta', 'Alfa', 'Gama']);
  });

  it('avança turnos, pula derrotados e abre nova rodada', () => {
    let c = E.applyOrder(sample());
    c = E.nextTurn(c);
    expect(c.round).toBe(1);
    expect(E.current(c)?.name).toBe('Beta');
    c = E.updateCombatant(c, c.combatants[1]!.id, (x) => ({ ...x, defeated: true }));
    c = E.nextTurn(c);
    expect(E.current(c)?.name).toBe('Gama');
    c = E.nextTurn(c);
    expect(c.round).toBe(2);
    expect(E.current(c)?.name).toBe('Beta');
    c = E.previousTurn(c);
    expect(E.current(c)?.name).toBe('Gama');
  });

  it('dano consome temporário primeiro e cura respeita o máximo', () => {
    const t = { key: 'pv', label: 'PV', current: 10, max: 10, temp: 3 };
    const d = E.damage(t, 5);
    expect(d).toMatchObject({ current: 8, temp: 0 });
    expect(E.heal(d, 50).current).toBe(10);
  });

  it('efeitos com duração terminam e são registrados', () => {
    let c = E.applyOrder(sample());
    const alfa = c.combatants.find((x) => x.name === 'Alfa')!;
    c = E.updateCombatant(c, alfa.id, (x) => ({ ...x, effects: [{ id: 'e1', name: 'Atordoado', rounds: 1, tick: 'fim' }] }));
    c = E.tickEffects(c, alfa.id, 'fim');
    expect(c.combatants.find((x) => x.id === alfa.id)!.effects).toHaveLength(0);
    expect(c.log.at(-1)?.text).toContain('Atordoado');
  });

  it('mover mantém a vez no mesmo combatente', () => {
    let c = E.nextTurn(E.applyOrder(sample()));
    const cur = E.current(c)!.id;
    c = E.move(c, cur, 1);
    expect(E.current(c)?.id).toBe(cur);
  });
});

describe('repositório de combate', () => {
  it('padrões por sistema', () => {
    expect(defaultInitiativeMode('tormenta20')).toBe('rolagem');
    expect(defaultInitiativeMode('daggerheart')).toBe('livre');
    expect(initiativeFormula('tormenta20', 5)).toBe('1d20+5');
    expect(initiativeFormula('daggerheart', 5)).toBe('');
  });

  it('salva, lista e exclui', async () => {
    const saved = await saveCombat(newCombat('tormenta20', { name: 'Emboscada Teste' }), 'Criado', 'criar');
    expect((await getCombat(saved.id))?.name).toBe('Emboscada Teste');
    expect(await listCombats()).toHaveLength(1);
    await deleteCombat(saved);
    expect(await listCombats()).toHaveLength(0);
  });
});
