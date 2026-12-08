/**
 * NPCs e inimigos.
 *
 * - Ficha simples: dados narrativos (conceito, função, atitude, local…).
 * - Ficha avançada: acrescenta o bloco de estatísticas do sistema, com os campos
 *   do tipo "ameaça" do adaptador (nada é inventado: o adaptador só define os campos).
 * - Origem: criado à mão, copiado de um assunto de pacote ou de outro NPC.
 *   Com `linkedTo`, o registro é um VÍNCULO: exibe os dados do original e guarda
 *   apenas as notas locais; "desvincular" transforma em cópia independente.
 */
import type { BaseRecord } from '@/core/database/types';

export type NpcKind = 'npc' | 'inimigo';
export type NpcMode = 'simples' | 'avancada';

export const NPC_KIND_LABEL: Record<NpcKind, string> = { npc: 'NPC', inimigo: 'Inimigo' };

export interface NpcAbility {
  id: string;
  name: string;
  text: string;
}

export interface NpcLink {
  /** "npc": outro registro da biblioteca; "conteudo": assunto de pacote (uid). */
  type: 'npc' | 'conteudo';
  id: string;
}

export interface NpcRecord extends BaseRecord {
  schemaVersion: 1;
  kind: NpcKind;
  mode: NpcMode;
  system: string;
  name: string;
  /** Campanha a que pertence; ausente = biblioteca pessoal. */
  campaignId?: string;
  concept: string;
  role: string;
  attitude: string;
  location: string;
  tags: string[];
  description: string;
  notes: string;
  portrait?: string;
  /** Imagem da biblioteca usada como retrato (`portrait` guarda uma cópia da miniatura). */
  portraitImageId?: string;
  /** Estatísticas da ficha avançada (chaves = campos do tipo "ameaça" do sistema). */
  stats: Record<string, string | number>;
  abilities: NpcAbility[];
  /** Vínculo com o original (dados exibidos do original). */
  linkedTo?: NpcLink;
  /** De onde veio a cópia (apenas informativo). */
  copiedFrom?: NpcLink & { title: string };
}

export const NPC_FORMAT = 'mimir.npc';
export const NPC_FORMAT_VERSION = 1;
