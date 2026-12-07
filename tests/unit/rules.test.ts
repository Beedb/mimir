import { describe, expect, it } from 'vitest';
import { applyChanges, checkRequirements, computeDerived, fixedRoller, planAction, revertChanges, type ActorState } from '@/core/rules-engine';

describe('valores derivados', () => {
  it('ordena dependências, aplica modificadores e sobrescritas', () => {
    const r = computeDerived({
      context: { des: 2, nivel: 4 },
      formulas: { meio: 'floor(nivel / 2)', defesa: '10 + des + meio' },
      modifiers: [
        { target: 'defesa', op: 'add', value: '2', source: 'Escudo' },
        { target: 'defesa', op: 'add', value: '5', condition: 'nivel > 10', source: 'Inativo' },
      ],
    });
    expect(r.values.meio).toBe(2);
    expect(r.values.defesa).toBe(16);
    expect(r.breakdown.defesa!.modifiers).toHaveLength(1);
    const o = computeDerived({ context: { des: 2 }, formulas: { defesa: '10 + des' }, overrides: { defesa: 20 } });
    expect(o.values.defesa).toBe(20);
    expect(o.breakdown.defesa!.overridden).toBe(true);
    expect(o.breakdown.defesa!.computed).toBe(12);
  });

  it('detecta ciclos', () => {
    const r = computeDerived({ context: {}, formulas: { a: 'b + 1', b: 'a + 1' } });
    expect(r.errors.map((e) => e.key).sort()).toEqual(['a', 'b']);
  });

  it('não altera o contexto original', () => {
    const ctx = { base: { x: 1 } };
    computeDerived({ context: ctx, formulas: { 'base.y': 'base.x + 1' } });
    expect(ctx.base).toEqual({ x: 1 });
  });
});

describe('requisitos', () => {
  const reqs = [
    { id: 'nivel', expr: 'nivel >= 5', message: 'Nível 5' },
    { id: 'for', expr: 'for >= 2', message: 'Força 2', severity: 'warning' as const },
  ];
  it('três estados', () => {
    expect(checkRequirements(reqs, { nivel: 5, for: 2 }).state).toBe('valid');
    expect(checkRequirements(reqs, { nivel: 5, for: 1 }).state).toBe('warning');
    expect(checkRequirements(reqs, { nivel: 1, for: 2 }).state).toBe('invalid');
  });
  it('exceções do mestre rebaixam para atenção', () => {
    const r = checkRequirements(reqs, { nivel: 1, for: 2 }, ['nivel']);
    expect(r.state).toBe('warning');
    expect(r.issues[0]!.waived).toBe(true);
  });
  it('erro de avaliação vira atenção', () => {
    expect(checkRequirements([{ expr: 'inexistente > 1', message: 'x' }], {}).state).toBe('warning');
  });
});

describe('fluxo de ações', () => {
  const self: ActorState = { values: { for: 3 }, resources: { pv: { current: 20, max: 20, min: 0 }, pm: { current: 4, max: 10 } }, conditions: [] };
  const target: ActorState = { values: {}, resources: { pv: { current: 10, max: 10, min: 0 } }, conditions: [] };

  it('planeja custo, rolagem e dano sem alterar nada', () => {
    const plan = planAction(
      {
        id: 'golpe',
        name: 'Golpe',
        costs: [{ resource: 'pm', amount: '2' }],
        rolls: [{ id: 'dano', expr: '1d8 + for' }],
        effects: [{ kind: 'damage', resource: 'pv', amount: 'rolagem.dano' }, { kind: 'addCondition', condition: 'caido' }],
      },
      self,
      { target, roller: fixedRoller([5]) },
    );
    expect(plan.blocked).toBe(false);
    expect(plan.rolls[0]!.total).toBe(8);
    expect(plan.requiresConfirmation).toBe(true);
    const t2 = applyChanges(target, plan.changes, 'target');
    expect(t2.resources.pv!.current).toBe(2);
    expect(t2.conditions).toEqual(['caido']);
    expect(target.resources.pv!.current).toBe(10);
    const s2 = applyChanges(self, plan.changes, 'self');
    expect(s2.resources.pm!.current).toBe(2);
    expect(revertChanges(t2, plan.changes, 'target')).toEqual(target);
  });

  it('bloqueia por recurso insuficiente', () => {
    const plan = planAction({ id: 'x', name: 'X', costs: [{ resource: 'pm', amount: '9' }] }, self, { roller: fixedRoller([1]) });
    expect(plan.blocked).toBe(true);
    expect(plan.validation.issues[0]!.message).toMatch(/insuficiente/);
  });

  it('cura respeita máximo e dano respeita mínimo', () => {
    const hurt: ActorState = { ...self, resources: { pv: { current: 18, max: 20, min: 0 } } };
    const heal = planAction({ id: 'c', name: 'Cura', effects: [{ kind: 'heal', resource: 'pv', amount: '10' }] }, hurt, { roller: fixedRoller([1]) });
    expect(heal.changes[0]).toMatchObject({ before: 18, after: 20 });
    const dmg = planAction({ id: 'd', name: 'Dano', effects: [{ kind: 'damage', resource: 'pv', amount: '99' }] }, hurt, { roller: fixedRoller([1]) });
    expect(dmg.changes[0]).toMatchObject({ after: 0 });
  });
});
