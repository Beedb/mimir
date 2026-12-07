/**
 * Regras genéricas do gerenciador (funções puras): ordem, turnos, rodadas,
 * dano/cura nos recursos e duração dos efeitos. Nada aqui é regra de sistema.
 */
import { createId, nowIso } from '@/shared/utilities/ids';
import type { CombatEffect, Combatant, CombatRecord, CombatTracker } from './types';

type C = Pick<CombatRecord, 'combatants' | 'round' | 'turnIndex' | 'log' | 'initiativeMode' | 'status'>;

export function logLine<T extends C>(c: T, text: string): T {
  return { ...c, log: [...c.log, { id: createId(), at: nowIso(), round: c.round, text }].slice(-500) };
}

/** Ordena pela iniciativa (maior primeiro; sem valor por último), mantendo a ordem atual nos empates. */
export function sortByInitiative(list: Combatant[]): Combatant[] {
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => {
      const va = a.x.initiative;
      const vb = b.x.initiative;
      if (va === null && vb === null) return a.i - b.i;
      if (va === null) return 1;
      if (vb === null) return -1;
      return vb - va || a.i - b.i;
    })
    .map((e) => e.x);
}

/** Reordena mantendo a vez com o mesmo combatente. */
export function reorder<T extends C>(c: T, next: Combatant[]): T {
  const currentId = c.combatants[c.turnIndex]?.id;
  const idx = currentId ? next.findIndex((x) => x.id === currentId) : 0;
  return { ...c, combatants: next, turnIndex: Math.max(0, idx) };
}

export function applyOrder<T extends C>(c: T): T {
  return c.initiativeMode === 'livre' ? c : reorder(c, sortByInitiative(c.combatants));
}

export function move<T extends C>(c: T, id: string, delta: -1 | 1): T {
  const list = [...c.combatants];
  const i = list.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return c;
  [list[i], list[j]] = [list[j]!, list[i]!];
  return reorder(c, list);
}

export const current = (c: C): Combatant | undefined => (c.round > 0 ? c.combatants[c.turnIndex] : undefined);

/** Desconta a duração dos efeitos ligados ao turno de `ownerId` no momento indicado. */
export function tickEffects<T extends C>(c: T, ownerId: string, moment: 'inicio' | 'fim'): T {
  let out = c;
  const ended: string[] = [];
  const combatants = c.combatants.map((x) => {
    let changed = false;
    const effects: CombatEffect[] = [];
    for (const e of x.effects) {
      const owner = e.ownerId ?? x.id;
      if (e.rounds === undefined || owner !== ownerId || (e.tick ?? 'fim') !== moment) {
        effects.push(e);
        continue;
      }
      changed = true;
      const rounds = e.rounds - 1;
      if (rounds <= 0) ended.push(`${e.name} terminou em ${x.name}.`);
      else effects.push({ ...e, rounds });
    }
    return changed ? { ...x, effects } : x;
  });
  out = { ...out, combatants };
  for (const t of ended) out = logLine(out, t);
  return out;
}

function nextActive(list: Combatant[], from: number, dir: 1 | -1): number {
  for (let k = 1; k <= list.length; k++) {
    const i = (from + dir * k + list.length * k) % list.length;
    if (!list[i]!.defeated) return i;
  }
  return -1;
}

/** Começa o combate: rodada 1, vez do primeiro combatente ativo. */
export function start<T extends C>(c: T): T {
  if (!c.combatants.length) throw new Error('Adicione combatentes antes de começar.');
  let out = applyOrder({ ...c, status: 'ativo' as const, round: 1, turnIndex: 0 });
  const first = out.combatants[0]!.defeated ? nextActive(out.combatants, 0, 1) : 0;
  if (first < 0) throw new Error('Todos os combatentes estão fora de combate.');
  out = logLine({ ...out, turnIndex: first }, 'Combate iniciado — rodada 1.');
  out = logLine(out, `Vez de ${out.combatants[first]!.name}.`);
  return tickEffects(out, out.combatants[first]!.id, 'inicio');
}

/** Passa a vez (fim do turno atual, início do próximo; nova rodada ao dar a volta). */
export function nextTurn<T extends C>(c: T): T {
  if (c.round === 0) return start(c);
  const cur = c.combatants[c.turnIndex];
  let out = cur ? tickEffects(c, cur.id, 'fim') : c;
  const i = nextActive(out.combatants, out.turnIndex, 1);
  if (i < 0) return logLine(out, 'Nenhum combatente ativo.');
  if (i <= out.turnIndex) {
    out = { ...out, round: out.round + 1 };
    out = logLine(out, `Rodada ${out.round}.`);
  }
  out = { ...out, turnIndex: i };
  out = logLine(out, `Vez de ${out.combatants[i]!.name}.`);
  return tickEffects(out, out.combatants[i]!.id, 'inicio');
}

/** Volta a vez (sem desfazer durações — use o histórico para desfazer). */
export function previousTurn<T extends C>(c: T): T {
  if (c.round === 0) return c;
  const i = nextActive(c.combatants, c.turnIndex, -1);
  if (i < 0) return c;
  let out = c;
  if (i >= c.turnIndex) {
    if (c.round <= 1) return c;
    out = { ...out, round: out.round - 1 };
  }
  out = { ...out, turnIndex: i };
  return logLine(out, `Voltou para a vez de ${out.combatants[i]!.name} (rodada ${out.round}).`);
}

// ---------- Recursos ----------

/** Dano: consome primeiro o valor temporário, depois o atual (pode ficar negativo). */
export function damage(t: CombatTracker, amount: number): CombatTracker {
  const n = Math.max(0, Math.floor(amount));
  const fromTemp = Math.min(t.temp, n);
  return { ...t, temp: t.temp - fromTemp, current: t.current - (n - fromTemp) };
}

/** Cura/recuperação: soma ao atual, limitado ao máximo quando houver. */
export function heal(t: CombatTracker, amount: number): CombatTracker {
  const n = Math.max(0, Math.floor(amount));
  const v = t.current + n;
  return { ...t, current: t.max === null ? v : Math.min(t.max, Math.max(t.current, v)) };
}

export function updateCombatant<T extends C>(c: T, id: string, fn: (x: Combatant) => Combatant): T {
  return { ...c, combatants: c.combatants.map((x) => (x.id === id ? fn(x) : x)) };
}

export function removeCombatant<T extends C>(c: T, id: string): T {
  const i = c.combatants.findIndex((x) => x.id === id);
  if (i < 0) return c;
  const combatants = c.combatants.filter((x) => x.id !== id).map((x) => ({ ...x, effects: x.effects.map((e) => (e.ownerId === id ? { ...e, ownerId: undefined } : e)) }));
  let turnIndex = c.turnIndex;
  if (i < turnIndex) turnIndex--;
  if (turnIndex >= combatants.length) turnIndex = 0;
  return { ...c, combatants, turnIndex };
}
