import type { DocumentFormat, Locator } from '@/core/database/types';

export function locatorLabel(format: DocumentFormat, l: Locator): string {
  if (format === 'pdf') return `Página ${l.page ?? 1}`;
  if (format === 'epub') return `Capítulo ${(l.chapter ?? 0) + 1}${l.scroll ? ` · ${Math.round(l.scroll * 100)}%` : ''}`;
  if (l.scroll !== undefined) return `Posição ${Math.round(l.scroll * 100)}%`;
  return 'Documento';
}

export function readerLink(documentId: string, versionId: string, l: Locator, annotationId?: string): string {
  const p = new URLSearchParams({ versao: versionId });
  if (l.page) p.set('pagina', String(l.page));
  if (l.chapter !== undefined) p.set('cap', String(l.chapter));
  if (l.scroll !== undefined) p.set('pos', l.scroll.toFixed(4));
  if (annotationId) p.set('anotacao', annotationId);
  return `/documentos/${documentId}/ler?${p.toString()}`;
}

export function locatorFromParams(params: URLSearchParams): Locator | null {
  const page = params.get('pagina');
  const cap = params.get('cap');
  const pos = params.get('pos');
  if (!page && !cap && !pos) return null;
  const l: Locator = {};
  if (page) l.page = Math.max(1, Number(page) || 1);
  if (cap) l.chapter = Math.max(0, Number(cap) || 0);
  if (pos) l.scroll = Math.min(1, Math.max(0, Number(pos) || 0));
  return l;
}
