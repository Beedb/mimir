/**
 * Cálculo de valores derivados: fórmulas + modificadores + sobrescritas manuais.
 * Resolve dependências em ordem topológica e detecta ciclos.
 */
import { compile, evaluate, type EvalContext, type EvalOptions } from './evaluator';
import { collectVariables } from './parser';

export type ModifierOp = 'add' | 'mul' | 'set' | 'min' | 'max';

export interface Modifier {
  /** Chave do valor afetado (ex.: "defesa"). */
  target: string;
  op: ModifierOp;
  /** Expressão do valor do modificador. */
  value: string;
  /** Condição opcional (expressão booleana). */
  condition?: string;
  /** Origem legível (ex.: "Armadura de couro"). */
  source?: string;
}

export interface AppliedModifier {
  source?: string;
  op: ModifierOp;
  value: number;
}

export interface DerivedBreakdown {
  key: string;
  base: number;
  modifiers: AppliedModifier[];
  computed: number;
  final: number;
  overridden: boolean;
  error?: string;
}

export interface DerivedResult {
  values: Record<string, number>;
  breakdown: Record<string, DerivedBreakdown>;
  errors: { key: string; message: string }[];
}

export interface DerivedInput {
  /** Valores básicos (atributos, nível...) — acessíveis por caminho. */
  context: EvalContext;
  formulas: Record<string, string>;
  modifiers?: Modifier[];
  /** Sobrescritas manuais (têm precedência sobre o cálculo). */
  overrides?: Record<string, number>;
  /** Variável ausente: erro (padrão) ou zero (ex.: poder que o personagem não tem). */
  missing?: EvalOptions['missing'];
}

const ORDER: ModifierOp[] = ['set', 'add', 'mul', 'max', 'min'];

export function computeDerived(input: DerivedInput): DerivedResult {
  const { formulas, modifiers = [], overrides = {} } = input;
  const opts: EvalOptions = input.missing ? { missing: input.missing } : {};
  const keys = new Set<string>([...Object.keys(formulas), ...modifiers.map((m) => m.target)]);
  const errors: DerivedResult['errors'] = [];

  // Dependências: variáveis citadas que também são chaves derivadas.
  const deps = new Map<string, Set<string>>();
  for (const key of keys) {
    const set = new Set<string>();
    const exprs = [formulas[key], ...modifiers.filter((m) => m.target === key).flatMap((m) => [m.value, m.condition])];
    for (const ex of exprs) {
      if (!ex) continue;
      try {
        for (const v of collectVariables(compile(ex))) if (keys.has(v) && v !== key) set.add(v);
      } catch (e) {
        errors.push({ key, message: (e as Error).message });
      }
    }
    deps.set(key, set);
  }

  // Ordenação topológica (Kahn).
  const order: string[] = [];
  const indeg = new Map<string, number>();
  for (const k of keys) indeg.set(k, deps.get(k)!.size);
  const queue = [...keys].filter((k) => indeg.get(k) === 0);
  while (queue.length) {
    const k = queue.shift()!;
    order.push(k);
    for (const [other, d] of deps) {
      if (d.has(k)) {
        indeg.set(other, indeg.get(other)! - 1);
        if (indeg.get(other) === 0) queue.push(other);
      }
    }
  }
  const cyclic = [...keys].filter((k) => !order.includes(k));
  for (const k of cyclic) errors.push({ key: k, message: 'Dependência circular entre fórmulas.' });

  // Contexto mutável com os derivados já calculados (sem alterar o original).
  const ctx: EvalContext = { ...input.context };
  const values: Record<string, number> = {};
  const breakdown: Record<string, DerivedBreakdown> = {};

  for (const key of order) {
    const b: DerivedBreakdown = { key, base: 0, modifiers: [], computed: 0, final: 0, overridden: false };
    try {
      const f = formulas[key];
      if (f) b.base = num(evaluate(f, ctx, opts).value);
      else {
        const existing = lookup(input.context, key);
        b.base = typeof existing === 'number' ? existing : 0;
      }
      let value = b.base;
      const mods = modifiers
        .filter((m) => m.target === key)
        .sort((a, z) => ORDER.indexOf(a.op) - ORDER.indexOf(z.op));
      for (const m of mods) {
        if (m.condition && !evaluate(m.condition, ctx, opts).value) continue;
        const mv = num(evaluate(m.value, ctx, opts).value);
        b.modifiers.push({ source: m.source, op: m.op, value: mv });
        if (m.op === 'set') value = mv;
        else if (m.op === 'add') value += mv;
        else if (m.op === 'mul') value *= mv;
        else if (m.op === 'max') value = Math.max(value, mv);
        else if (m.op === 'min') value = Math.min(value, mv);
      }
      b.computed = value;
    } catch (e) {
      b.error = (e as Error).message;
      errors.push({ key, message: b.error });
    }
    if (Object.prototype.hasOwnProperty.call(overrides, key)) {
      b.final = overrides[key]!;
      b.overridden = true;
    } else b.final = b.computed;
    values[key] = b.final;
    breakdown[key] = b;
    assign(ctx, key, b.final);
  }
  return { values, breakdown, errors };
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  throw new Error(`Resultado não numérico: ${String(v)}`);
}

function lookup(ctx: EvalContext, key: string): unknown {
  let cur: unknown = ctx;
  for (const seg of key.split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

/** Atribui por caminho, clonando objetos intermediários para não mutar a entrada. */
function assign(ctx: EvalContext, key: string, value: number) {
  const segs = key.split('.');
  let cur: Record<string, unknown> = ctx;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i]!;
    const next = cur[s];
    const clone = next && typeof next === 'object' ? { ...(next as object) } : {};
    cur[s] = clone;
    cur = clone as Record<string, unknown>;
  }
  cur[segs[segs.length - 1]!] = value;
}
