import { cryptoRoller, type DiceRoller, type DiceRollRecord } from './dice';
import { evaluate, type EvalContext } from './evaluator';

export interface RollResult {
  id: string;
  formula: string;
  label?: string;
  total: number;
  dice: DiceRollRecord[];
  /** Diferença entre o total e a soma dos dados (modificadores fixos). */
  modifier: number;
  at: string;
}

/** Rola uma fórmula livre (painel de rolagens, janela rápida). */
export function rollFormula(
  formula: string,
  opts: { ctx?: EvalContext; roller?: DiceRoller; label?: string } = {},
): RollResult {
  const res = evaluate(formula, opts.ctx ?? {}, { roller: opts.roller ?? cryptoRoller });
  const total = typeof res.value === 'number' ? res.value : Number(res.value);
  const diceSum = res.dice.reduce((s, d) => s + d.total, 0);
  return {
    id: crypto.randomUUID(),
    formula,
    label: opts.label,
    total,
    dice: res.dice,
    modifier: total - diceSum,
    at: new Date().toISOString(),
  };
}
