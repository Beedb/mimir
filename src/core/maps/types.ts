/**
 * Mapas (fase 8): imagem de fundo da biblioteca, camadas e marcadores com
 * relações e visibilidade. Sem grade/tokens de VTT.
 */
import type { BaseRecord } from '@/core/database/types';

/** público: aparece na visão dos jogadores; privado: só para você; mestre: só na visão do mestre. */
export type Visibility = 'publico' | 'privado' | 'mestre';
export const VISIBILITY_LABEL: Record<Visibility, string> = { publico: 'Público', privado: 'Privado', mestre: 'Só o mestre' };

export interface MapLayer {
  id: string;
  name: string;
  visible: boolean;
  visibility: Visibility;
  color: string;
}

export type MarkerLink =
  | { type: 'mapa'; id: string }
  | { type: 'marcador'; id: string }
  | { type: 'npc'; id: string }
  | { type: 'personagem'; id: string }
  | { type: 'combate'; id: string }
  | { type: 'regra'; system: string; uid: string }
  | { type: 'url'; url: string };

export interface MapMarker {
  id: string;
  layerId: string;
  /** Posição em frações (0–1) da imagem. */
  x: number;
  y: number;
  label: string;
  note: string;
  icon: MarkerIcon;
  color: string;
  visibility: Visibility;
  links: MarkerLink[];
}

export const MARKER_ICONS = ['pin', 'castelo', 'cidade', 'masmorra', 'perigo', 'tesouro', 'npc', 'missao', 'portal', 'nota'] as const;
export type MarkerIcon = (typeof MARKER_ICONS)[number];
export const MARKER_ICON_LABEL: Record<MarkerIcon, string> = {
  pin: 'Marcador',
  castelo: 'Castelo',
  cidade: 'Cidade',
  masmorra: 'Masmorra',
  perigo: 'Perigo',
  tesouro: 'Tesouro',
  npc: 'NPC',
  missao: 'Missão',
  portal: 'Portal/ligação',
  nota: 'Nota',
};
export const MARKER_GLYPH: Record<MarkerIcon, string> = { pin: '●', castelo: '♜', cidade: '⌂', masmorra: '▼', perigo: '!', tesouro: '◆', npc: '☺', missao: '?', portal: '◎', nota: '✎' };

export interface MapRecord extends BaseRecord {
  schemaVersion: 1;
  name: string;
  campaignId?: string;
  /** Imagem da biblioteca usada como fundo. */
  imageId: string;
  /** Arquivo da imagem (indexado, para referência de armazenamento). */
  fileId: string;
  width: number;
  height: number;
  /** Mapa "pai" (ex.: cidade dentro do continente). */
  parentId?: string;
  layers: MapLayer[];
  markers: MapMarker[];
  description: string;
  visibility: Visibility;
}
