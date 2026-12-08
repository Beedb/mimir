/**
 * Biblioteca de imagens (fase 8). O arquivo original (tabela `files`) nunca é
 * alterado: corte e rotação são guardados como edição não destrutiva.
 */
import type { BaseRecord } from '@/core/database/types';

export interface ImageCrop {
  /** Frações (0–1) da imagem já rotacionada. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImageEdit {
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  crop: ImageCrop | null;
}

export interface ImageRecord extends BaseRecord {
  schemaVersion: 1;
  name: string;
  fileId: string;
  /** SHA-256 do original (igual ao do arquivo). */
  hash: string;
  type: string;
  size: number;
  width: number;
  height: number;
  /** Pasta como caminho ("Mapas/Arton"); vazio = raiz. Indexado como folderId. */
  folderId: string;
  tags: string[];
  favorite: boolean;
  description: string;
  credits: string;
  edit: ImageEdit;
  /** Miniatura (data URL WebP/JPEG) da imagem editada. */
  thumb: string;
}

export const NO_EDIT: ImageEdit = { rotate: 0, flipH: false, crop: null };
