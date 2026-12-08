/**
 * Ataque contra alvos (Tormenta20, cap. 5 — Combate).
 * - "Ao fazer um teste, um 20 natural sempre é um sucesso, e um 1 natural sempre é uma falha."
 * - Acerto crítico: acertar rolando valor igual ou maior que a margem de ameaça; multiplica os dados de dano da arma
 *   (com passos), não bônus numéricos nem dados extras.
 * - Tabela 5-3: Situações Especiais (modificadores do atacante e do alvo, camuflagem e cobertura).
 */

export type Camouflage = 'none' | 'leve' | 'total';

export interface TargetState {
  id: string;
  name: string;
  defense: number;
  rd: number;
  cover: boolean;
  camouflage: Camouflage;
  prone: boolean;
  blind: boolean;
  flatFooted: boolean;
}

export interface AttackerState {
  prone: boolean;
  blind: boolean;
  high: boolean;
  flanking: boolean;
  invisible: boolean;
  dazzled: boolean;
}

export interface AttackOptions {
  /** Ataque corpo a corpo (flanquear e alvo caído dependem disso). */
  melee: boolean;
  /** Ignora camuflagem e cobertura leves (Teleguiado). */
  ignoreLight?: boolean;
  /** Pontos de RD ignorados (Penetrante, Romper Resistências). */
  ignoreRd?: number;
  /** Ao errar, causa metade do dano, sem efeitos de acerto (Golpe de Raspão). */
  halfOnMiss?: boolean;
  /** Bônus de dano cumulativo por acerto (Tornado de Dor: +2). */
  perHit?: number;
  /** Empurra 1,5m para cada 10 pontos de dano causado (Impactante). */
  push?: boolean;
}

export const NO_ATTACKER: AttackerState = { prone: false, blind: false, high: false, flanking: false, invisible: false, dazzled: false };

export const newTarget = (n: number): TargetState => ({
  id: `alvo-${n}`,
  name: `Alvo ${n}`,
  defense: 10,
  rd: 0,
  cover: false,
  camouflage: 'none',
  prone: false,
  blind: false,
  flatFooted: false,
});

/** Modificador no teste de ataque (Tabela 5-3, "O atacante está..."). */
export function attackModifier(att: AttackerState, target: TargetState, melee: boolean): number {
  let m = 0;
  if (att.prone) m -= 5;
  if (att.high) m += 2;
  if (att.flanking && melee) m += 2;
  if (att.invisible && !target.blind) m += 5; // "não se aplica a alvos cegos"
  if (att.dazzled) m -= 2;
  return m;
}

/** Modificador na Defesa do alvo (Tabela 5-3, "O alvo está..."). */
export function defenseModifier(target: TargetState, melee: boolean, ignoreLight = false): number {
  let m = 0;
  if (target.prone) m += melee ? -5 : 5;
  if (target.blind) m -= 5;
  if (target.flatFooted) m -= 5;
  if (target.cover && !ignoreLight) m += 5;
  return m;
}

/** Chance de falha em d10 (1–2 = 20%; 1–5 = 50%). Vale a maior: atacante cego ou camuflagem do alvo. */
export function missChance(att: AttackerState, target: TargetState, ignoreLight = false): number {
  const camo = target.camouflage === 'total' ? 5 : target.camouflage === 'leve' && !ignoreLight ? 2 : 0;
  return Math.max(att.blind ? 5 : 0, camo);
}

export interface TargetOutcome {
  id: string;
  name: string;
  /** Defesa efetiva (com modificadores). */
  defense: number;
  /** Resultado do ataque contra este alvo (com modificadores do atacante). */
  attack: number;
  hit: boolean;
  crit: boolean;
  /** Motivo do erro ou do acerto automático. */
  note?: string;
  /** Dano antes da RD (0 se errou, sem Golpe de Raspão). */
  raw: number;
  /** RD efetiva do alvo depois do que é ignorado. */
  rd: number;
  damage: number;
  /** Metros empurrados (Impactante). */
  push: number;
}

export interface ResolveInput {
  /** d20 mantido do teste de ataque. */
  natural: number;
  /** Total do teste de ataque (sem os modificadores da Tabela 5-3). */
  total: number;
  /** Margem de ameaça (20 se a arma não informa). */
  threat?: number;
  /** Rolagem de dano normal (com bônus). */
  damage: number;
  /** Dados extras do crítico (os dados da arma rolados mais (multiplicador − 1) vezes). */
  critExtra: number;
  /** d10 de falha por alvo (usado só quando há chance de falha). */
  missRolls: number[];
  attacker: AttackerState;
  targets: TargetState[];
  options: AttackOptions;
}

export function resolveAttack(inp: ResolveInput): TargetOutcome[] {
  const o = inp.options;
  const first = inp.targets.map((t, i) => {
    const attack = inp.total + attackModifier(inp.attacker, t, o.melee);
    const defense = t.defense + defenseModifier(t, o.melee, o.ignoreLight);
    const chance = missChance(inp.attacker, t, o.ignoreLight);
    const d10 = inp.missRolls[i] ?? 10;
    let hit: boolean;
    let note: string | undefined;
    if (inp.natural === 1) {
      hit = false;
      note = '1 natural';
    } else if (chance && d10 <= chance) {
      hit = false;
      note = `falha por ${chance === 5 ? '50%' : '20%'} (d10 = ${d10})`;
    } else if (inp.natural === 20) {
      hit = true;
      note = attack < defense ? '20 natural' : undefined;
    } else hit = attack >= defense;
    const crit = hit && inp.natural >= (inp.threat ?? 20);
    return { t, attack, defense, hit, crit, note };
  });
  const hits = first.filter((x) => x.hit).length;
  return first.map(({ t, attack, defense, hit, crit, note }) => {
    let raw = 0;
    if (hit) raw = inp.damage + (crit ? inp.critExtra : 0) + (o.perHit ?? 0) * hits;
    else if (o.halfOnMiss) raw = Math.floor(inp.damage / 2);
    const rd = Math.max(0, t.rd - (o.ignoreRd ?? 0));
    const damage = raw > 0 ? Math.max(0, raw - rd) : 0;
    // "Empurra o alvo 1,5m para cada 10 pontos de dano causado (arredondado para baixo)."
    const push = o.push && hit ? Math.floor(damage / 10) * 1.5 : 0;
    return { id: t.id, name: t.name, defense, attack, hit, crit, ...(note ? { note } : {}), raw, rd, damage, push };
  });
}

/** Dados que o crítico multiplica: "1d8" × 3 → "2d8" a mais. */
export function critExtraFormula(dice: string, multiplier: number): string {
  const extra = Math.max(0, multiplier - 1);
  if (!extra) return '';
  return [...dice.matchAll(/(\d*)d(\d+)/gi)].map((m) => `${(Number(m[1]) || 1) * extra}d${m[2]}`).join('+');
}

/** Alcance um passo maior (Distante): corpo a corpo → curto → médio → longo. Distâncias do cap. 3. */
export const RANGE_STEPS = ['Corpo a corpo', 'Curto', 'Médio', 'Longo'] as const;
export const RANGE_METERS: Record<string, string> = { Curto: '9m', Médio: '30m', Longo: '90m' };
export function stepRange(range: string | undefined, steps: number): string | undefined {
  if (!steps) return range;
  const i = Math.max(0, RANGE_STEPS.findIndex((r) => r.toLowerCase() === (range ?? 'Corpo a corpo').toLowerCase()));
  return RANGE_STEPS[Math.min(RANGE_STEPS.length - 1, i + steps)];
}
