import { describe, expect, it } from 'vitest';
import { critExtraFormula, newTarget, NO_ATTACKER, resolveAttack, stepRange, type ResolveInput } from '@/systems/tormenta20/targeting';

const base = (patch: Partial<ResolveInput> = {}): ResolveInput => ({
  natural: 10,
  total: 15,
  damage: 12,
  critExtra: 0,
  missRolls: [],
  attacker: NO_ATTACKER,
  targets: [{ ...newTarget(1), defense: 15 }],
  options: { melee: true },
  ...patch,
});
const one = (patch: Partial<ResolveInput> = {}) => resolveAttack(base(patch))[0]!;

describe('ataque contra o alvo (Tabela 5-3, críticos, RD)', () => {
  it('acerta com resultado igual à Defesa; 20 natural sempre acerta, 1 natural sempre erra', () => {
    expect(one()).toMatchObject({ hit: true, damage: 12 });
    expect(one({ total: 14 }).hit).toBe(false);
    expect(one({ natural: 20, total: 21, targets: [{ ...newTarget(1), defense: 40 }] })).toMatchObject({ hit: true, note: '20 natural' });
    expect(one({ natural: 1, total: 40 })).toMatchObject({ hit: false, note: '1 natural' });
  });

  it('modificadores do atacante e do alvo', () => {
    const t = newTarget(1);
    expect(one({ targets: [{ ...t, defense: 15, cover: true }] }).defense).toBe(20);
    expect(one({ targets: [{ ...t, defense: 15, cover: true }], options: { melee: true, ignoreLight: true } }).defense).toBe(15); // Teleguiado
    expect(one({ targets: [{ ...t, defense: 15, prone: true }] }).defense).toBe(10);
    expect(one({ targets: [{ ...t, defense: 15, prone: true }], options: { melee: false } }).defense).toBe(20);
    expect(one({ targets: [{ ...t, defense: 15, flatFooted: true, blind: true }] }).defense).toBe(5);
    expect(one({ attacker: { ...NO_ATTACKER, flanking: true, high: true } }).attack).toBe(19);
    expect(one({ attacker: { ...NO_ATTACKER, flanking: true }, options: { melee: false } }).attack).toBe(15); // flanquear só corpo a corpo
    expect(one({ attacker: { ...NO_ATTACKER, invisible: true }, targets: [{ ...t, defense: 15, blind: true }] }).attack).toBe(15); // invisível não vale contra cego
    expect(one({ attacker: { ...NO_ATTACKER, prone: true, dazzled: true } }).attack).toBe(8);
  });

  it('camuflagem: 20% (1–2 no d10) e 50% (1–5); Teleguiado ignora só a leve', () => {
    const leve = [{ ...newTarget(1), defense: 10, camouflage: 'leve' as const }];
    expect(one({ targets: leve, missRolls: [2] })).toMatchObject({ hit: false, note: 'falha por 20% (d10 = 2)' });
    expect(one({ targets: leve, missRolls: [3] }).hit).toBe(true);
    expect(one({ targets: leve, missRolls: [1], options: { melee: true, ignoreLight: true } }).hit).toBe(true);
    const total = [{ ...newTarget(1), defense: 10, camouflage: 'total' as const }];
    expect(one({ targets: total, missRolls: [5], options: { melee: true, ignoreLight: true } }).hit).toBe(false);
    expect(one({ attacker: { ...NO_ATTACKER, blind: true }, targets: [{ ...newTarget(1), defense: 10 }], missRolls: [4] }).hit).toBe(false);
  });

  it('crítico soma os dados extras; RD, RD ignorada, empurrão, metade ao errar e bônus por acerto', () => {
    expect(one({ natural: 19, total: 25, threat: 19, critExtra: 9 })).toMatchObject({ crit: true, damage: 21 });
    expect(one({ natural: 19, total: 25, threat: 20, critExtra: 9 })).toMatchObject({ crit: false, damage: 12 });
    const rd = [{ ...newTarget(1), defense: 10, rd: 15 }];
    expect(one({ targets: rd, damage: 30 })).toMatchObject({ raw: 30, rd: 15, damage: 15 });
    expect(one({ targets: rd, damage: 30, options: { melee: true, ignoreRd: 10 } })).toMatchObject({ rd: 5, damage: 25 });
    // Impactante: 1,5m para cada 10 pontos de dano causado (22 → 3m).
    expect(one({ damage: 22, options: { melee: true, push: true } }).push).toBe(3);
    expect(one({ total: 5, damage: 13, options: { melee: true, halfOnMiss: true } })).toMatchObject({ hit: false, damage: 6 });
    // Tornado de Dor: +2 por acerto, aplicado a cada alvo atingido.
    const out = resolveAttack(base({ targets: [{ ...newTarget(1), defense: 10 }, { ...newTarget(2), defense: 12 }, { ...newTarget(3), defense: 30 }], options: { melee: true, perHit: 2 } }));
    expect(out.map((x) => x.damage)).toEqual([16, 16, 0]);
  });

  it('dados do crítico e passos de alcance', () => {
    expect(critExtraFormula('1d8', 3)).toBe('2d8');
    expect(critExtraFormula('2d6', 2)).toBe('2d6');
    expect(critExtraFormula('1d4+1d6', 4)).toBe('3d4+3d6');
    expect(stepRange(undefined, 1)).toBe('Curto');
    expect(stepRange('Curto', 1)).toBe('Médio');
    expect(stepRange('Médio', 2)).toBe('Longo');
  });
});
