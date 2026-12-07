/**
 * Formatos da Biblioteca Documental: detecção pelo conteúdo real do arquivo
 * (assinatura binária / estrutura do ZIP), nunca só pela extensão.
 */
import type { DocumentFormat } from '@/core/database/types';
import { listZipEntries } from './zip';

export interface FormatInfo {
  id: DocumentFormat;
  label: string;
  extensions: string[];
  /** Possui texto extraível (busca, comparação, exportação em texto). */
  textual: boolean;
}

export const FORMATS: Record<DocumentFormat, FormatInfo> = {
  pdf: { id: 'pdf', label: 'PDF', extensions: ['pdf'], textual: true },
  epub: { id: 'epub', label: 'EPUB', extensions: ['epub'], textual: true },
  docx: { id: 'docx', label: 'DOCX', extensions: ['docx'], textual: true },
  odt: { id: 'odt', label: 'ODT', extensions: ['odt'], textual: true },
  markdown: { id: 'markdown', label: 'Markdown', extensions: ['md', 'markdown'], textual: true },
  txt: { id: 'txt', label: 'Texto', extensions: ['txt', 'text'], textual: true },
  json: { id: 'json', label: 'JSON', extensions: ['json'], textual: true },
  image: { id: 'image', label: 'Imagem', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'], textual: false },
  svg: { id: 'svg', label: 'SVG', extensions: ['svg'], textual: false },
  zip: { id: 'zip', label: 'ZIP', extensions: ['zip'], textual: false },
};

export const ACCEPT_ATTRIBUTE = Object.values(FORMATS)
  .flatMap((f) => f.extensions.map((e) => `.${e}`))
  .join(',');

/** Tamanho máximo aceito por arquivo. */
export const MAX_DOCUMENT_BYTES = 512 * 1024 * 1024;
/** Arquivos de texto acima disso não são abertos como texto. */
const MAX_TEXT_BYTES = 64 * 1024 * 1024;

export function extensionOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1]!.toLowerCase() : '';
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function titleFromFileName(name: string): string {
  const base = baseName(name).replace(/\.[a-z0-9]+$/i, '');
  return base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Documento sem título';
}

const IMAGE_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

export const MIME_BY_FORMAT: Record<DocumentFormat, string> = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  markdown: 'text/markdown',
  txt: 'text/plain',
  json: 'application/json',
  image: 'image/png',
  svg: 'image/svg+xml',
  zip: 'application/zip',
};

function startsWith(head: Uint8Array, bytes: number[], offset = 0) {
  return bytes.every((b, i) => head[offset + i] === b);
}

export interface DetectedFormat {
  format: DocumentFormat;
  mimeType: string;
}

export class FormatError extends Error {}

/**
 * Detecta o formato pelo conteúdo. Lança FormatError quando o arquivo não é
 * suportado ou quando o conteúdo não corresponde à extensão.
 */
export async function detectFormat(blob: Blob, name: string): Promise<DetectedFormat> {
  if (blob.size === 0) throw new FormatError('Arquivo vazio.');
  if (blob.size > MAX_DOCUMENT_BYTES) throw new FormatError('Arquivo maior que o limite de 512 MB.');
  const ext = extensionOf(name);
  const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());

  if (startsWith(head, [0x25, 0x50, 0x44, 0x46])) return { format: 'pdf', mimeType: MIME_BY_FORMAT.pdf };
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47])) return { format: 'image', mimeType: 'image/png' };
  if (startsWith(head, [0xff, 0xd8, 0xff])) return { format: 'image', mimeType: 'image/jpeg' };
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) return { format: 'image', mimeType: 'image/webp' };
  if (startsWith(head, [0x47, 0x49, 0x46, 0x38])) return { format: 'image', mimeType: 'image/gif' };

  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04]) || startsWith(head, [0x50, 0x4b, 0x05, 0x06])) {
    const entries = await listZipEntries(blob);
    const names = new Set(entries.map((e) => e.name));
    if (names.has('mimetype')) {
      const { readZipEntry } = await import('./zip');
      const mt = new TextDecoder().decode(await readZipEntry(blob, 'mimetype')).trim();
      if (mt === 'application/epub+zip') return { format: 'epub', mimeType: MIME_BY_FORMAT.epub };
      if (mt === 'application/vnd.oasis.opendocument.text') return { format: 'odt', mimeType: MIME_BY_FORMAT.odt };
    }
    if (names.has('word/document.xml')) return { format: 'docx', mimeType: MIME_BY_FORMAT.docx };
    if (['epub', 'odt', 'docx'].includes(ext)) throw new FormatError(`O arquivo não é um ${ext.toUpperCase()} válido.`);
    return { format: 'zip', mimeType: MIME_BY_FORMAT.zip };
  }

  if (['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'zip', 'epub', 'docx', 'odt'].includes(ext)) {
    throw new FormatError(`O conteúdo não corresponde à extensão .${ext}.`);
  }

  // Formatos de texto: decidir pela extensão e validar o conteúdo.
  if (blob.size > MAX_TEXT_BYTES) throw new FormatError('Arquivo de texto grande demais (máx. 64 MB).');
  const text = await blob.text();
  if (/\u0000/.test(text.slice(0, 8000))) throw new FormatError('Arquivo binário não suportado.');
  const trimmed = text.trimStart();
  if (ext === 'svg' || (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(trimmed) && !['md', 'markdown', 'txt'].includes(ext))) {
    if (!/<svg[\s>]/i.test(trimmed)) throw new FormatError('O arquivo não é um SVG válido.');
    return { format: 'svg', mimeType: MIME_BY_FORMAT.svg };
  }
  if (ext === 'json') {
    try {
      JSON.parse(text);
    } catch {
      throw new FormatError('JSON inválido.');
    }
    return { format: 'json', mimeType: MIME_BY_FORMAT.json };
  }
  if (ext === 'md' || ext === 'markdown') return { format: 'markdown', mimeType: MIME_BY_FORMAT.markdown };
  if (ext === 'txt' || ext === 'text' || ext === '') return { format: 'txt', mimeType: MIME_BY_FORMAT.txt };
  throw new FormatError(`Formato .${ext} não suportado.`);
}

export function imageMimeFromName(name: string): string | undefined {
  return IMAGE_MIME[extensionOf(name)];
}

export function formatLabel(format: DocumentFormat): string {
  return FORMATS[format].label;
}

export const FORMAT_ICON: Record<DocumentFormat, 'file' | 'book' | 'image' | 'archive' | 'scroll' | 'hash'> = {
  pdf: 'file',
  epub: 'book',
  docx: 'scroll',
  odt: 'scroll',
  markdown: 'scroll',
  txt: 'scroll',
  json: 'hash',
  image: 'image',
  svg: 'image',
  zip: 'archive',
};
