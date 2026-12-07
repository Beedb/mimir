/** Geradores de números para rolagens. */
export interface DiceRoller {
  /** Retorna um inteiro uniforme entre 1 e `sides`. */
  roll(sides: number): number;
}

export interface DiceRollRecord {
  text: string;
  count: number;
  sides: number;
  rolls: number[];
  kept: number[];
  total: number;
}

/** Rolador padrão: usa crypto.getRandomValues com rejeição para evitar viés de módulo. */
export const cryptoRoller: DiceRoller = {
  roll(sides: number): number {
    if (sides <= 1) return 1;
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / sides) * sides;
    for (;;) {
      crypto.getRandomValues(buf);
      const v = buf[0]!;
      if (v < limit) return (v % sides) + 1;
    }
  },
};

/** Rolador determinístico (mulberry32) para testes e reprodutibilidade. */
export function seededRoller(seed: number): DiceRoller {
  let a = seed >>> 0;
  return {
    roll(sides: number) {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      return Math.floor(r * sides) + 1;
    },
  };
}

/** Rolador fixo: devolve os valores em sequência (útil para testes). */
export function fixedRoller(values: number[]): DiceRoller {
  let i = 0;
  return {
    roll(sides: number) {
      const v = values[i++ % values.length] ?? 1;
      return Math.min(Math.max(1, v), sides);
    },
  };
}

export function rollDice(
  count: number,
  sides: number,
  roller: DiceRoller,
  keep?: { mode: 'high' | 'low'; n: number },
  text = `${count}d${sides}`,
): DiceRollRecord {
  const rolls = Array.from({ length: count }, () => roller.roll(sides));
  let kept = rolls;
  if (keep) {
    const sorted = [...rolls].sort((a, b) => (keep.mode === 'high' ? b - a : a - b));
    kept = sorted.slice(0, keep.n);
  }
  return { text, count, sides, rolls, kept, total: kept.reduce((s, v) => s + v, 0) };
}
