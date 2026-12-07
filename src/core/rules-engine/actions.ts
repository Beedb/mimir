/**
 * Fluxo de ações (automação de fichas e combate):
 * 1. verificar requisitos → 2. verificar recursos → 3. aplicar modificadores →
 * 4. rolar → 5. calcular → 6. propor dano/cura/efeitos → 7. confirmação.
 *
 * O plano é puro: nada é alterado até `applyChanges`. Cada alteração guarda o
 * valor anterior, permitindo reverter (`revertChanges`).
 */
import type { DiceRoller, DiceRollRecord } from './dice';
import { evaluate, resolvePath, type EvalContext } from './evaluator';
import { checkRequirements, mergeValidation, type Requirement, type ValidationResult } from './requirements';

export interface ResourcePool {
  current: number;
  max?: number;
  min?: number;
}

export interface ActorState {
  /** Valores numéricos livres acessíveis às expressões. */
  values: Record<string, unknown>;
  /** Recursos consumíveis (ex.: pv, pm). As chaves vêm do sistema/pacote. */
  resources: Record<string, ResourcePool>;
  conditions: string[];
}

export interface ActionCost {
  resource: string;
  amount: string;
}

export interface ActionRoll {
  id: string;
  label?: string;
  expr: string;
}

export type ActionEffect =
  | { kind: 'damage'; resource: string; amount: string; label?: string }
  | { kind: 'heal'; resource: string; amount: string; label?: string }
  | { kind: 'resource'; resource: string; amount: string; label?: string }
  | { kind: 'addCondition'; condition: string; label?: string }
  | { kind: 'removeCondition'; condition: string; label?: string };

export interface ActionDefinition {
  id: string;
  name: string;
  requirements?: Requirement[];
  costs?: ActionCost[];
  rolls?: ActionRoll[];
  effects?: ActionEffect[];
  /** Efeitos que exigem confirmação antes de aplicar (padrão: verdadeiro). */
  confirm?: boolean;
}

export type Change =
  | { type: 'resource'; actor: 'self' | 'target'; resource: string; before: number; after: number; reason: string }
  | { type: 'condition'; actor: 'self' | 'target'; condition: string; added: boolean; reason: string };

export interface RollOutcome {
  id: string;
  label?: string;
  expr: string;
  total: number;
  dice: DiceRollRecord[];
}

export interface ActionPlan {
  actionId: string;
  validation: ValidationResult;
  rolls: RollOutcome[];
  changes: Change[];
  requiresConfirmation: boolean;
  blocked: boolean;
}

function contextFor(self: ActorState, target?: ActorState, rolls: Record<string, number> = {}): EvalContext {
  const res = (s: ActorState) =>
    Object.fromEntries(Object.entries(s.resources).map(([k, v]) => [k, { atual: v.current, max: v.max ?? v.current }]));
  return {
    ...self.values,
    recursos: res(self),
    alvo: target ? { ...target.values, recursos: res(target) } : {},
    rolagem: rolls,
  };
}

export function planAction(
  action: ActionDefinition,
  self: ActorState,
  opts: { target?: ActorState; roller: DiceRoller; exceptions?: string[] },
): ActionPlan {
  const ctx0 = contextFor(self, opts.target);
  const reqs = checkRequirements(action.requirements ?? [], ctx0, opts.exceptions);

  // Recursos
  const changes: Change[] = [];
  const costIssues: ValidationResult = { state: 'valid', issues: [] };
  for (const cost of action.costs ?? []) {
    const pool = self.resources[cost.resource];
    let amount = 0;
    try {
      amount = Number(evaluate(cost.amount, ctx0).value);
    } catch (e) {
      costIssues.issues.push({ state: 'invalid', message: `Custo inválido (${cost.resource}): ${(e as Error).message}` });
      continue;
    }
    if (!pool) {
      costIssues.issues.push({ state: 'invalid', message: `Recurso "${cost.resource}" não existe.` });
      continue;
    }
    if (pool.current < amount) {
      costIssues.issues.push({
        state: 'invalid',
        message: `Recurso insuficiente: ${cost.resource} (${pool.current}/${amount}).`,
      });
    }
    changes.push({
      type: 'resource',
      actor: 'self',
      resource: cost.resource,
      before: pool.current,
      after: pool.current - amount,
      reason: `Custo de ${action.name}`,
    });
  }
  costIssues.state = costIssues.issues.length ? 'invalid' : 'valid';
  const validation = mergeValidation(reqs, costIssues);

  // Rolagens
  const rolls: RollOutcome[] = [];
  const rollValues: Record<string, number> = {};
  for (const r of action.rolls ?? []) {
    const ctx = contextFor(self, opts.target, rollValues);
    const res = evaluate(r.expr, ctx, { roller: opts.roller });
    const total = Number(res.value);
    rollValues[r.id] = total;
    rolls.push({ id: r.id, label: r.label, expr: r.expr, total, dice: res.dice });
  }

  // Efeitos (sobre o alvo, se houver; senão sobre si mesmo)
  const ctx = contextFor(self, opts.target, rollValues);
  const recipient = opts.target ?? self;
  const actor: 'self' | 'target' = opts.target ? 'target' : 'self';
  const running = new Map<string, number>();
  for (const eff of action.effects ?? []) {
    if (eff.kind === 'addCondition' || eff.kind === 'removeCondition') {
      changes.push({
        type: 'condition',
        actor,
        condition: eff.condition,
        added: eff.kind === 'addCondition',
        reason: eff.label ?? action.name,
      });
      continue;
    }
    const pool = recipient.resources[eff.resource];
    if (!pool) continue;
    const before = running.get(eff.resource) ?? pool.current;
    const amount = Number(evaluate(eff.amount, ctx, { roller: opts.roller }).value);
    let after = before;
    if (eff.kind === 'damage') after = before - Math.max(0, amount);
    else if (eff.kind === 'heal') after = Math.min(pool.max ?? Infinity, before + Math.max(0, amount));
    else after = before + amount;
    if (pool.min !== undefined) after = Math.max(pool.min, after);
    running.set(eff.resource, after);
    changes.push({ type: 'resource', actor, resource: eff.resource, before, after, reason: eff.label ?? action.name });
  }

  return {
    actionId: action.id,
    validation,
    rolls,
    changes,
    requiresConfirmation: action.confirm !== false && changes.length > 0,
    blocked: validation.state === 'invalid',
  };
}

function applyTo(state: ActorState, changes: Change[], actor: 'self' | 'target', forward: boolean): ActorState {
  const next: ActorState = {
    values: state.values,
    resources: Object.fromEntries(Object.entries(state.resources).map(([k, v]) => [k, { ...v }])),
    conditions: [...state.conditions],
  };
  const list = forward ? changes : [...changes].reverse();
  for (const c of list) {
    if (c.actor !== actor) continue;
    if (c.type === 'resource') {
      const pool = next.resources[c.resource];
      if (pool) pool.current = forward ? c.after : c.before;
    } else {
      const add = forward ? c.added : !c.added;
      if (add && !next.conditions.includes(c.condition)) next.conditions.push(c.condition);
      if (!add) next.conditions = next.conditions.filter((x) => x !== c.condition);
    }
  }
  return next;
}

export function applyChanges(state: ActorState, changes: Change[], actor: 'self' | 'target' = 'self'): ActorState {
  return applyTo(state, changes, actor, true);
}

export function revertChanges(state: ActorState, changes: Change[], actor: 'self' | 'target' = 'self'): ActorState {
  return applyTo(state, changes, actor, false);
}

export { resolvePath };
