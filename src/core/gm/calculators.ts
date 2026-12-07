/**
 * Calculadoras do mestre baseadas no motor de regras (sem regras de sistema
 * embutidas): distribuição de uma fórmula de dados e chance contra uma dificuldade.
 */
import { evaluate, seededRoller, type DiceRoller } from '@/core/rules-engine';

export interface Distribution {
  formula: string;
  samples: number;
  /** true quando calculado por enumeração completa (resultado exato). */
  exact: boolean;
  min: number;
  max: number;
  mean: number;
  /** valor → probabilidade (0..1). */
  probs: Map<number, number>;
}

/** Roller que percorre todas as combinações (odômetro) para enumeração exata. */
function enumeratingRoller(): { roller: DiceRoller; next: () => boolean; reset: () => void } {
  const sides: number[] = [];
  const values: number[] = [];
  let pos = 0;
  return {
    roller: {
      roll(n: number) {
        if (pos >= sides.length) {
          sides.push(n);
          values.push(1);
        }
        return values[pos++]!;
      },
    },
    reset: () => {
      pos = 0;
    },
    next: () => {
      for (let i = values.length - 1; i >= 0; i--) {
        if (values[i]! < sides[i]!) {
          values[i]!++;
          values.length = i + 1;
          sides.length = i + 1;
          return true;
        }
      }
      return false;
    },
  };
}

const EXACT_LIMIT = 200_000;

/** Distribuição de uma fórmula: exata quando há até 200 mil combinações; senão, por amostragem. */
export function distribution(formula: string, opts: { samples?: number; seed?: number } = {}): Distribution {
  const counts = new Map<number, number>();
  // Tentativa exata.
  const en = enumeratingRoller();
  let combos = 0;
  let exact = true;
  for (;;) {
    en.reset();
    const v = Number(evaluate(formula, {}, { roller: en.roller }).value);
    counts.set(v, (counts.get(v) ?? 0) + 1);
    combos++;
    if (combos > EXACT_LIMIT) {
      exact = false;
      break;
    }
    if (!en.next()) break;
  }
  let total = combos;
  if (!exact) {
    counts.clear();
    const roller = seededRoller(opts.seed ?? Date.now());
    total = opts.samples ?? 50_000;
    for (let i = 0; i < total; i++) {
      const v = Number(evaluate(formula, {}, { roller }).value);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
  }
  const keys = [...counts.keys()].filter(Number.isFinite).sort((a, b) => a - b);
  const probs = new Map(keys.map((k) => [k, counts.get(k)! / total]));
  const mean = keys.reduce((s, k) => s + k * probs.get(k)!, 0);
  return { formula, samples: total, exact, min: keys[0] ?? 0, max: keys[keys.length - 1] ?? 0, mean, probs };
}

/** Probabilidade de o resultado ser ≥ alvo (ou ≤ alvo). */
export function chance(d: Distribution, target: number, mode: 'atLeast' | 'atMost' = 'atLeast'): number {
  let p = 0;
  for (const [v, pr] of d.probs) if (mode === 'atLeast' ? v >= target : v <= target) p += pr;
  return Math.min(1, Math.max(0, p));
}
