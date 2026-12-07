/**
 * Modelo comum dos leitores de texto ("fluxo"): o documento vira uma lista de
 * capítulos em HTML sanitizado + sumário. Usado por Markdown, TXT, JSON,
 * DOCX, ODT e EPUB.
 */
import { renderMarkdown, sanitizeDocumentHtml } from '@/core/validation/sanitize';

export interface FlowChapter {
  title: string;
  html: string;
}

export interface TocItem {
  label: string;
  chapter: number;
  /** id do elemento de destino dentro do capítulo. */
  anchor?: string;
  level: number;
}

export interface FlowDocument {
  title?: string;
  author?: string;
  chapters: FlowChapter[];
  toc: TocItem[];
  /** 'code' usa fonte monoespaçada (JSON). */
  mode: 'prose' | 'code';
  /** Libera URLs de objetos criados para imagens. */
  dispose?: () => void;
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Atribui ids estáveis aos títulos (h1–h4) de um HTML já sanitizado e devolve
 * o sumário correspondente.
 */
export function withHeadingAnchors(html: string, chapter: number, prefix = `c${chapter}`): { html: string; toc: TocItem[] } {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const toc: TocItem[] = [];
  tpl.content.querySelectorAll('h1, h2, h3, h4').forEach((h, i) => {
    const id = `mimir-${prefix}-h${i}`;
    h.setAttribute('id', id);
    const label = (h.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (label) toc.push({ label: label.slice(0, 200), chapter, anchor: id, level: Number(h.tagName[1]) });
  });
  return { html: tpl.innerHTML, toc };
}

/** Normaliza níveis do sumário para começar em 1. */
export function normalizeTocLevels(toc: TocItem[]): TocItem[] {
  if (!toc.length) return toc;
  const min = Math.min(...toc.map((t) => t.level));
  return toc.map((t) => ({ ...t, level: t.level - min + 1 }));
}

export function markdownToFlow(markdown: string, title?: string): FlowDocument {
  const { html, toc } = withHeadingAnchors(sanitizeDocumentHtml(renderMarkdown(markdown)), 0);
  return { title, chapters: [{ title: title ?? 'Documento', html }], toc: normalizeTocLevels(toc), mode: 'prose' };
}

export function textToFlow(text: string, title?: string): FlowDocument {
  return { title, chapters: [{ title: title ?? 'Documento', html: `<pre class="mimir-plain">${escapeHtml(text)}</pre>` }], toc: [], mode: 'prose' };
}

export function jsonToFlow(text: string, title?: string): FlowDocument {
  let pretty = text;
  try {
    pretty = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    /* mantém o original */
  }
  return { title, chapters: [{ title: title ?? 'JSON', html: `<pre class="mimir-code"><code>${escapeHtml(pretty)}</code></pre>` }], toc: [], mode: 'code' };
}

export function htmlToFlow(rawHtml: string, title?: string): FlowDocument {
  const { html, toc } = withHeadingAnchors(sanitizeDocumentHtml(rawHtml), 0);
  return { title, chapters: [{ title: title ?? 'Documento', html }], toc: normalizeTocLevels(toc), mode: 'prose' };
}

/** Texto puro de um capítulo (para busca, comparação e exportação). */
export function htmlToText(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.replace(/<\/(p|div|h[1-6]|li|tr|blockquote|pre|section|article|dt|dd|figcaption)>/gi, '$&\n').replace(/<br\s*\/?>/gi, '\n');
  return (tpl.content.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/** Resolve um caminho relativo dentro de um pacote ZIP (EPUB/ODT). */
export function resolveZipPath(baseFile: string, rel: string): string {
  const clean = decodeURIComponent(rel.split('#')[0]!.split('?')[0]!);
  if (!clean) return baseFile;
  const parts = clean.startsWith('/') ? [] : baseFile.split('/').slice(0, -1);
  for (const seg of clean.replace(/^\//, '').split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}
