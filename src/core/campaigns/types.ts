/**
 * Tipos de campanhas, sessões e registros (pistas, missões, decisões…).
 *
 * A ficha do personagem continua sendo a fonte dos dados do personagem; a
 * campanha guarda só o vínculo (`characters.campaignId`) e a trajetória.
 */
import type { BaseRecord } from '@/core/database/types';

export type CampaignStatus = 'planejada' | 'ativa' | 'pausada' | 'encerrada';

export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = {
  planejada: 'Planejada',
  ativa: 'Ativa',
  pausada: 'Pausada',
  encerrada: 'Encerrada',
};

export type ParticipantRole = 'mestre' | 'jogador' | 'convidado';

export interface Participant {
  id: string;
  name: string;
  role: ParticipantRole;
  contact?: string;
  notes?: string;
  active: boolean;
}

export type TrajectoryStatus = 'ativo' | 'ausente' | 'aposentado' | 'morto' | 'saiu';

export const TRAJECTORY_STATUS_LABEL: Record<TrajectoryStatus, string> = {
  ativo: 'Ativo',
  ausente: 'Ausente',
  aposentado: 'Aposentado',
  morto: 'Morto',
  saiu: 'Saiu da campanha',
};

/** Trajetória do personagem nesta campanha (a ficha fica no módulo de personagens). */
export interface Trajectory {
  characterId: string;
  /** Nome guardado para exibir mesmo se a ficha for excluída. */
  name: string;
  participantId?: string;
  status: TrajectoryStatus;
  joinedAt: string;
  notes: string;
  /** Campanha de onde foi transferido (cópia), quando houver. */
  copiedFrom?: { campaignId?: string; characterId: string };
}

export type ThreadKind = 'pista' | 'misterio' | 'missao' | 'decisao' | 'consequencia';

export const THREAD_KIND_LABEL: Record<ThreadKind, string> = {
  pista: 'Pista',
  misterio: 'Mistério',
  missao: 'Missão',
  decisao: 'Decisão dos jogadores',
  consequencia: 'Consequência',
};
export const THREAD_KIND_PLURAL: Record<ThreadKind, string> = {
  pista: 'Pistas',
  misterio: 'Mistérios',
  missao: 'Missões',
  decisao: 'Decisões',
  consequencia: 'Consequências',
};

export type ThreadStatus = 'aberta' | 'resolvida' | 'abandonada';

export const THREAD_STATUS_LABEL: Record<ThreadStatus, string> = {
  aberta: 'Em aberto',
  resolvida: 'Resolvida',
  abandonada: 'Abandonada',
};

/** Registro rastreável da campanha (pista, mistério, missão, decisão ou consequência). */
export interface CampaignThread {
  id: string;
  kind: ThreadKind;
  title: string;
  text: string;
  status: ThreadStatus;
  /** Sessões em que apareceu. */
  sessionIds: string[];
  /** Registros relacionados (ex.: decisão → consequência). */
  relatedIds: string[];
  npcIds: string[];
  createdAt: string;
}

export interface InfoItem {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
}

/** Abas da página da campanha (estrutura personalizável por campanha). */
export const CAMPAIGN_TABS = [
  { id: 'visao', label: 'Visão geral' },
  { id: 'participantes', label: 'Participantes' },
  { id: 'personagens', label: 'Personagens' },
  { id: 'sessoes', label: 'Sessões' },
  { id: 'preparacoes', label: 'Preparações' },
  { id: 'npcs', label: 'NPCs' },
  { id: 'inimigos', label: 'Inimigos' },
  { id: 'registros', label: 'Pistas e missões' },
  { id: 'informacoes', label: 'Informações importantes' },
  { id: 'notas', label: 'Notas' },
  { id: 'historico', label: 'Histórico' },
] as const;
export type CampaignTabId = (typeof CAMPAIGN_TABS)[number]['id'];

export interface CampaignLayout {
  tabs: { id: CampaignTabId; hidden?: boolean; label?: string }[];
}

export interface CampaignRecord extends BaseRecord {
  schemaVersion: 1;
  name: string;
  system: string;
  status: CampaignStatus;
  /** Frase curta para os cartões. */
  tagline: string;
  /** Visão geral (Markdown). */
  overview: string;
  startedAt?: string;
  setting?: string;
  image?: string;
  participants: Participant[];
  trajectories: Trajectory[];
  threads: CampaignThread[];
  info: InfoItem[];
  notes: string;
  layout: CampaignLayout;
}

export type SessionStatus = 'planejada' | 'realizada' | 'cancelada';

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = {
  planejada: 'Planejada',
  realizada: 'Realizada',
  cancelada: 'Cancelada',
};

export interface SessionRecord extends BaseRecord {
  schemaVersion: 1;
  campaignId: string;
  number: number;
  title: string;
  /** Data (AAAA-MM-DD). */
  date: string;
  status: SessionStatus;
  /** Resumo curto (registro estruturado). */
  summary: string;
  /** Diário livre (Markdown). */
  journal: string;
  notes: string;
  /** Participantes presentes. */
  participantIds: string[];
  /** Personagens presentes. */
  characterIds: string[];
  /** NPCs envolvidos. */
  npcIds: string[];
  /** Recompensas e experiência (texto livre — o sistema define as regras). */
  rewards: string;
  /** Preparação usada nesta sessão. */
  preparationId?: string;
}

export const CAMPAIGN_FORMAT = 'mimir.campaign';
export const CAMPAIGN_FORMAT_VERSION = 1;
