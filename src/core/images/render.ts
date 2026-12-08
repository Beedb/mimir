/**
 * Renderização no navegador (canvas): dimensões, miniaturas e exportação da
 * versão editada. O original nunca é modificado.
 */
import { fit, outputRect, rotatedSize } from './geometry';
import type { ImageEdit } from './types';

export async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* SVG e alguns formatos: usa <img> */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const sizeOf = (src: ImageBitmap | HTMLImageElement) => ('naturalWidth' in src ? { w: src.naturalWidth, h: src.naturalHeight } : { w: src.width, h: src.height });

export async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const s = sizeOf(await decode(blob));
  return { width: s.w, height: s.h };
}

/** Desenha a imagem editada num canvas, limitada a `max` px no maior lado. */
export async function renderEdited(blob: Blob, edit: ImageEdit, max = Infinity): Promise<HTMLCanvasElement> {
  const src = await decode(blob);
  const { w, h } = sizeOf(src);
  const r = rotatedSize(w, h, edit.rotate);
  const full = document.createElement('canvas');
  full.width = r.w;
  full.height = r.h;
  const ctx = full.getContext('2d')!;
  ctx.translate(r.w / 2, r.h / 2);
  ctx.rotate((edit.rotate * Math.PI) / 180);
  if (edit.flipH) ctx.scale(-1, 1);
  ctx.drawImage(src, -w / 2, -h / 2);
  const o = outputRect(w, h, edit);
  const size = fit(o.sw, o.sh, max);
  const out = document.createElement('canvas');
  out.width = size.w;
  out.height = size.h;
  out.getContext('2d')!.drawImage(full, o.sx, o.sy, o.sw, o.sh, 0, 0, size.w, size.h);
  return out;
}

export async function makeThumb(blob: Blob, edit: ImageEdit, max = 320): Promise<string> {
  const c = await renderEdited(blob, edit, max);
  const webp = c.toDataURL('image/webp', 0.8);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', 0.8);
}

export async function exportEdited(blob: Blob, edit: ImageEdit, type = 'image/png'): Promise<Blob> {
  const c = await renderEdited(blob, edit);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao gerar a imagem.'))), type, 0.92));
}
