/**
 * Tipos das ferramentas do mestre: preparações, listas aleatórias e resultados salvos.
 */
import type { BaseRecord } from '@/core/database/types';

// ---------- Preparações ----------

export interface PrepCheck {
  id: string;
  text: string;
  done: boolean;
}

export interface PrepEvent {
  id: string;
  title: string;
  text: string;
}

export interface PrepEncounterMember {
  id: string;
  /** NPC/inimigo da biblioteca ou assunto de pacote (uid). */
  ref?: { type: 'npc' | 'conteudo'; id: string };
  name: string;
  qty: number;
}

export interface PrepEncounter {
  id: string;
  title: string;
  text: string;
  members: PrepEncounterMember[];
}

export type PrepStatus = 'rascunho' | 'pronta' | 'usada';

export const PREP_STATUS_LABEL: Record<PrepStatus, string> = { rascunho: 'Rascunho', pronta: 'Pronta', usada: 'Usada' };

export interface PreparationRecord extends BaseRecord {
  schemaVersion: 1;
  title: string;
  campaignId?: string;
  sessionId?: string;
  status: PrepStatus;
  /** Editor livre (Markdown). */
  content: string;
  /** Modelos estruturados. */
  agenda: PrepCheck[];
  events: PrepEvent[];
  npcIds: string[];
  encounters: PrepEncounter[];
  keyInfo: PrepCheck[];
}

// ---------- Listas aleatórias ----------

export const LIST_KINDS = [
  { id: 'nomes', label: 'Nomes' },
  { id: 'eventos', label: 'Eventos' },
  { id: 'ocorrencias', label: 'Ocorrências' },
  { id: 'missoes', label: 'Missões' },
  { id: 'ganchos', label: 'Ganchos narrativos' },
  { id: 'tracos', label: 'Traços de NPC' },
  { id: 'lugares', label: 'Lugares' },
  { id: 'outros', label: 'Outros' },
] as const;
export type ListKind = (typeof LIST_KINDS)[number]['id'];

export interface ListItem {
  id: string;
  text: string;
  /** Peso relativo (padrão 1). */
  weight: number;
}

export interface RandomListRecord extends BaseRecord {
  schemaVersion: 1;
  name: string;
  kind: ListKind;
  /** Sistema a que se refere; ausente = qualquer. */
  system?: string;
  description: string;
  items: ListItem[];
}

// ---------- Resultados salvos ----------

export interface GeneratedRecord extends BaseRecord {
  schemaVersion: 1;
  /** Gerador de origem (ex.: "tabela", "lista", "conteudo", "combinacao", "npc"). */
  kind: string;
  title: string;
  /** Resultado em Markdown. */
  text: string;
  /** Descrição da origem (tabela, lista, filtros…). */
  source: string;
  campaignId?: string;
  tags: string[];
}
