/**
 * Gerenciador de combate (fase 7) — sem VTT: iniciativa, turnos, rodadas,
 * recursos (PV etc.), condições/efeitos com duração e registro do combate.
 *
 * Nenhuma regra de sistema é embutida aqui: a fórmula de iniciativa, os bônus
 * e os recursos vêm do adaptador do sistema, das fichas e dos pacotes; o resto
 * é preenchido pelo mestre.
 */
import type { BaseRecord } from '@/core/database/types';

export type CombatStatus = 'preparando' | 'ativo' | 'encerrado';
export const COMBAT_STATUS_LABEL: Record<CombatStatus, string> = { preparando: 'Em preparação', ativo: 'Em andamento', encerrado: 'Encerrado' };

/** Como a ordem dos turnos é definida. */
export type InitiativeMode = 'rolagem' | 'manual' | 'livre';
export const INITIATIVE_MODE_LABEL: Record<InitiativeMode, string> = {
  rolagem: 'Rolar iniciativa',
  manual: 'Valores informados',
  livre: 'Ordem livre (sem iniciativa)',
};

export type CombatSide = 'aliado' | 'inimigo' | 'neutro';
export const SIDE_LABEL: Record<CombatSide, string> = { aliado: 'Aliado', inimigo: 'Inimigo', neutro: 'Neutro' };

/** Recurso acompanhado no combate (PV, PM, Fadiga…). */
export interface CombatTracker {
  key: string;
  label: string;
  current: number;
  max: number | null;
  temp: number;
}

/** Quando a duração de um efeito é descontada. */
export type TickMoment = 'inicio' | 'fim';

export interface CombatEffect {
  id: string;
  name: string;
  /** Assunto de pacote (condição) de onde veio, quando houver. */
  uid?: string;
  note?: string;
  /** Rodadas restantes; ausente = até ser removido. */
  rounds?: number;
  /** Desconta no início ou no fim do turno de `ownerId`. */
  tick?: TickMoment;
  /** Combatente em cujo turno a duração é descontada (padrão: o próprio alvo). */
  ownerId?: string;
}

export type CombatantSource =
  | { type: 'personagem'; id: string; sync: boolean }
  | { type: 'npc'; id: string }
  | { type: 'conteudo'; id: string }
  | { type: 'livre' };

export interface Combatant {
  id: string;
  name: string;
  side: CombatSide;
  source: CombatantSource;
  /** Fórmula da rolagem de iniciativa (ex.: "1d20+5"). */
  initiativeFormula: string;
  initiative: number | null;
  trackers: CombatTracker[];
  effects: CombatEffect[];
  /** Valores de referência exibidos (ex.: Defesa, Dificuldade). */
  stats: { label: string; value: string }[];
  defeated: boolean;
  /** Oculto dos jogadores (ex.: emboscada) — apenas indicativo. */
  hidden: boolean;
  notes: string;
}

export interface CombatLogEntry {
  id: string;
  at: string;
  round: number;
  text: string;
}

export interface CombatRecord extends BaseRecord {
  schemaVersion: 1;
  name: string;
  system: string;
  campaignId?: string;
  status: CombatStatus;
  initiativeMode: InitiativeMode;
  /** Rodada atual (0 = ainda não começou). */
  round: number;
  /** Índice do combatente da vez, na ordem atual. */
  turnIndex: number;
  combatants: Combatant[];
  log: CombatLogEntry[];
  notes: string;
}
