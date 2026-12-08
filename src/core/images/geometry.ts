/**
 * Geometria pura da edição não destrutiva (testável sem navegador).
 */
import type { ImageCrop, ImageEdit } from './types';

export function rotatedSize(w: number, h: number, rotate: ImageEdit['rotate']): { w: number; h: number } {
  return rotate === 90 || rotate === 270 ? { w: h, h: w } : { w, h };
}

export function clampCrop(c: ImageCrop | null): ImageCrop | null {
  if (!c) return null;
  const x = Math.min(Math.max(c.x, 0), 0.99);
  const y = Math.min(Math.max(c.y, 0), 0.99);
  const w = Math.min(Math.max(c.w, 0.01), 1 - x);
  const h = Math.min(Math.max(c.h, 0.01), 1 - y);
  if (x === 0 && y === 0 && w >= 0.999 && h >= 0.999) return null;
  return { x, y, w, h };
}

/** Retângulo de corte em pixels da imagem rotacionada e o tamanho final. */
export function outputRect(w: number, h: number, edit: ImageEdit): { sx: number; sy: number; sw: number; sh: number } {
  const r = rotatedSize(w, h, edit.rotate);
  const c = clampCrop(edit.crop) ?? { x: 0, y: 0, w: 1, h: 1 };
  return { sx: Math.round(c.x * r.w), sy: Math.round(c.y * r.h), sw: Math.max(1, Math.round(c.w * r.w)), sh: Math.max(1, Math.round(c.h * r.h)) };
}

export const rotateBy = (r: ImageEdit['rotate'], delta: 90 | -90): ImageEdit['rotate'] => (((r + delta + 360) % 360) as ImageEdit['rotate']);

/** Ajusta (w,h) para caber em `max` mantendo a proporção. */
export function fit(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function normalizeFolder(f: string): string {
  return f
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
    .join('/');
}
