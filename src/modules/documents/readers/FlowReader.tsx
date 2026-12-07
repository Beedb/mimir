/**
 * Leitor de texto ("fluxo") para Markdown, TXT, JSON, DOCX, ODT e EPUB:
 * HTML sanitizado, tema/fonte/espaçamento ajustáveis, sumário, busca em todo
 * o documento, destaques, posição de leitura e impressão.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { AnnotationRecord, DocumentFormat } from '@/core/database/types';
import type { FlowDocument } from '@/core/documents/convert/flow';
import { loadFlowDocument } from '@/core/documents/load';
import { Button } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { clearHighlights, findTextRanges, occurrenceOf, setHighlight } from '@/shared/utilities/textRanges';
import { HIGHLIGHT_COLORS, highlightName, type ReaderHandle, type ReaderProps, type TocEntry } from './types';
import s from './reader.module.css';

type Hit = { chapter: number; index: number };

export const FlowReader = forwardRef<ReaderHandle, ReaderProps & { format: DocumentFormat; fontSize: number; lineHeight: number; onFontSize(delta: number): void }>(function FlowReader(
  { blob, title, format, initial, annotations, focus, fontSize, lineHeight, onFontSize, onReady, onLocation, onError },
  ref,
) {
  const [flow, setFlow] = useState<FlowDocument | null>(null);
  const [chapter, setChapter] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ scroll?: number; anchor?: string; annotation?: AnnotationRecord; hit?: Hit } | null>(null);
  const search = useRef<{ q: string; hits: Hit[]; active: number }>({ q: '', hits: [], active: -1 });
  const annRef = useRef(annotations);
  annRef.current = annotations;

  useEffect(() => {
    let alive = true;
    let loaded: FlowDocument | null = null;
    setFlow(null);
    loadFlowDocument(format, blob, title)
      .then((f) => {
        if (!alive) return f.dispose?.();
        loaded = f;
        const start = Math.min(Math.max(0, initial?.chapter ?? 0), f.chapters.length - 1);
        setChapter(start);
        pending.current = { scroll: initial?.scroll };
        setFlow(f);
        const toc: TocEntry[] = f.toc.map((t) => ({ label: t.label, level: t.level, locator: { chapter: t.chapter }, anchor: t.anchor }));
        const multi = f.chapters.length > 1;
        if (multi && !toc.length) f.chapters.forEach((c, i) => toc.push({ label: c.title, level: 1, locator: { chapter: i } }));
        onReady({ toc, total: f.chapters.length, unit: multi ? 'capítulo' : null, canHighlight: true, canPrint: true, zoomable: false });
      })
      .catch((e: Error) => onError(`Não foi possível abrir o documento: ${e.message}`));
    return () => {
      alive = false;
      loaded?.dispose?.();
      clearHighlights('mimir-search', 'mimir-search-active', 'mimir-hl-focus', ...HIGHLIGHT_COLORS.map(highlightName));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, format]);

  const applyHighlights = useCallback(() => {
    const root = pageRef.current;
    if (!root) return;
    const byColor = new Map<string, Range[]>();
    const focusRanges: Range[] = [];
    for (const a of annRef.current) {
      if (a.kind !== 'highlight' || !a.quote || (a.locator.chapter ?? 0) !== chapter) continue;
      const r = findTextRanges(root, a.quote, { normalize: false })[a.occurrence ?? 0];
      if (!r) continue;
      const name = highlightName(a.color);
      byColor.set(name, [...(byColor.get(name) ?? []), r]);
      if (focus?.id === a.id) focusRanges.push(r);
    }
    for (const c of HIGHLIGHT_COLORS) setHighlight(highlightName(c), byColor.get(highlightName(c)) ?? []);
    setHighlight('mimir-hl-focus', focusRanges);
    const sr = search.current;
    if (sr.q) {
      const ranges = findTextRanges(root, sr.q);
      setHighlight('mimir-search', ranges);
      const hit = sr.hits[sr.active];
      setHighlight('mimir-search-active', hit && hit.chapter === chapter && ranges[hit.index] ? [ranges[hit.index]!] : []);
    } else clearHighlights('mimir-search', 'mimir-search-active');
  }, [chapter, focus]);

  const scrollToRange = (r: Range) => {
    const el = scrollRef.current;
    if (!el) return;
    const rect = r.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    el.scrollTo({ top: el.scrollTop + rect.top - box.top - el.clientHeight / 3 });
  };

  const findAnchor = (anchor: string): HTMLElement | null => {
    const root = pageRef.current;
    if (!root) return null;
    const esc = (v: string) => (typeof CSS !== 'undefined' && 'escape' in CSS ? CSS.escape(v) : v.replace(/["\\]/g, '\\$&'));
    return root.querySelector<HTMLElement>(`#${esc(anchor)}`) ?? root.querySelector<HTMLElement>(`#${esc(`user-content-${anchor}`)}`);
  };

  // Após renderizar o capítulo: aplicar posição pendente e destaques.
  useLayoutEffect(() => {
    if (!flow) return;
    const el = scrollRef.current;
    const p = pending.current;
    pending.current = null;
    applyHighlights();
    if (!el) return;
    if (p?.annotation?.quote && pageRef.current) {
      const r = findTextRanges(pageRef.current, p.annotation.quote, { normalize: false })[p.annotation.occurrence ?? 0];
      if (r) return scrollToRange(r);
    }
    if (p?.hit && pageRef.current) {
      const r = findTextRanges(pageRef.current, search.current.q)[p.hit.index];
      if (r) return scrollToRange(r);
    }
    if (p?.anchor) {
      const target = findAnchor(p.anchor);
      if (target) return void (el.scrollTop = target.offsetTop - 16);
    }
    el.scrollTop = p?.scroll ? p.scroll * Math.max(0, el.scrollHeight - el.clientHeight) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, chapter]);

  useEffect(() => {
    applyHighlights();
  }, [annotations, focus, applyHighlights]);

  // Relatar posição.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !flow) return;
    const report = () => {
      const max = Math.max(1, el.scrollHeight - el.clientHeight);
      const frac = Math.min(1, Math.max(0, el.scrollTop / max));
      const total = flow.chapters.length;
      onLocation({ locator: total > 1 ? { chapter, scroll: Number(frac.toFixed(4)) } : { scroll: Number(frac.toFixed(4)) }, position: chapter + 1, progress: (chapter + frac) / total });
    };
    report();
    el.addEventListener('scroll', report, { passive: true });
    return () => el.removeEventListener('scroll', report);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, chapter]);

  // Fonte maior/menor muda a altura: re-aplicar destaques.
  useEffect(() => {
    applyHighlights();
  }, [fontSize, lineHeight, applyHighlights]);

  const goChapter = (n: number, p: typeof pending.current = {}) => {
    if (!flow) return;
    const next = Math.min(Math.max(0, n), flow.chapters.length - 1);
    pending.current = p;
    if (next === chapter) {
      // mesmo capítulo: aplicar diretamente
      setChapter(next);
      requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        if (p?.annotation?.quote && pageRef.current) {
          const r = findTextRanges(pageRef.current, p.annotation.quote, { normalize: false })[p.annotation.occurrence ?? 0];
          if (r) return scrollToRange(r);
        }
        if (p?.hit && pageRef.current) {
          const r = findTextRanges(pageRef.current, search.current.q)[p.hit.index];
          if (r) return scrollToRange(r);
        }
        if (p?.anchor) {
          const t = findAnchor(p.anchor);
          if (t) return void (el.scrollTop = t.offsetTop - 16);
        }
        if (p?.scroll !== undefined) el.scrollTop = p.scroll * Math.max(0, el.scrollHeight - el.clientHeight);
      });
      pending.current = null;
    } else setChapter(next);
  };

  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a) return;
    const href = a.getAttribute('href') ?? '';
    e.preventDefault();
    if (href.startsWith('#mimir-ch:')) {
      const [, ch, anchor] = href.split(':');
      goChapter(Number(ch), { anchor: anchor || undefined });
    } else if (href.startsWith('#')) {
      goChapter(chapter, { anchor: href.slice(1) });
    } else if (/^(https?:|mailto:)/i.test(href)) {
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  };

  useImperativeHandle(
    ref,
    (): ReaderHandle => ({
      goTo(l, opts) {
        goChapter(l.chapter ?? 0, { scroll: l.scroll, anchor: opts?.anchor, annotation: opts?.annotation });
      },
      async search(query) {
        if (!flow) return 0;
        const hits: Hit[] = [];
        flow.chapters.forEach((c, i) => {
          // <template> não carrega imagens nem executa nada.
          const tpl = document.createElement('template');
          tpl.innerHTML = c.html;
          const n = findTextRanges(tpl.content, query).length;
          for (let k = 0; k < n; k++) hits.push({ chapter: i, index: k });
        });
        search.current = { q: query, hits, active: -1 };
        applyHighlights();
        return hits.length;
      },
      showHit(index) {
        const hit = search.current.hits[index];
        if (!hit) return;
        search.current.active = index;
        if (hit.chapter === chapter) {
          applyHighlights();
          const r = pageRef.current ? findTextRanges(pageRef.current, search.current.q)[hit.index] : undefined;
          if (r) scrollToRange(r);
        } else goChapter(hit.chapter, { hit });
      },
      clearSearch() {
        search.current = { q: '', hits: [], active: -1 };
        applyHighlights();
      },
      selection() {
        const sel = window.getSelection();
        const root = pageRef.current;
        if (!sel || sel.isCollapsed || !sel.rangeCount || !root) return null;
        const range = sel.getRangeAt(0);
        if (!root.contains(range.commonAncestorContainer)) return null;
        const occ = occurrenceOf(root, range);
        if (!occ) return null;
        const el = scrollRef.current!;
        const frac = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
        const multi = (flow?.chapters.length ?? 1) > 1;
        return { ...occ, locator: multi ? { chapter, scroll: Number(frac.toFixed(4)) } : { scroll: Number(frac.toFixed(4)) } };
      },
      zoom(delta) {
        onFontSize(delta === 'fit' ? 0 : delta);
      },
      print() {
        if (flow) printFlow(flow, title);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flow, chapter, applyHighlights],
  );

  if (!flow) return <div className={s.loading}>Abrindo documento…</div>;
  const current = flow.chapters[chapter]!;
  return (
    <div
      ref={scrollRef}
      className={s.flowScroll}
      tabIndex={0}
      aria-label="Conteúdo do documento"
      style={{ ['--reader-font-size' as string]: `${fontSize}px`, ['--reader-line-height' as string]: String(lineHeight) }}
    >
      <article
        key={chapter}
        ref={pageRef}
        className={cx(s.page, flow.mode === 'code' && s.pageCode)}
        onClick={onClick}
        // HTML já sanitizado (DOMPurify) na conversão.
        dangerouslySetInnerHTML={{ __html: current.html }}
      />
      {flow.chapters.length > 1 && (
        <nav className={s.chapterNav} aria-label="Navegação entre capítulos">
          <Button variant="ghost" icon="chevronLeft" disabled={chapter === 0} onClick={() => goChapter(chapter - 1)}>
            Anterior
          </Button>
          <span className={s.small}>
            {chapter + 1} / {flow.chapters.length}
          </span>
          <Button variant="ghost" icon="chevronRight" disabled={chapter >= flow.chapters.length - 1} onClick={() => goChapter(chapter + 1)}>
            Próximo
          </Button>
        </nav>
      )}
    </div>
  );
});

const PRINT_CSS = `
  @page { margin: 2cm; }
  body { font-family: Georgia, 'Times New Roman', serif; font-size: 12pt; line-height: 1.5; color: #000; background: #fff; margin: 0; }
  h1, h2, h3, h4 { page-break-after: avoid; line-height: 1.25; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #999; padding: 4px 6px; vertical-align: top; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font-family: 'Courier New', monospace; font-size: 10pt; }
  blockquote { border-left: 3px solid #999; margin-left: 0; padding-left: 1em; }
  section + section { page-break-before: always; }
  a { color: #000; }
`;

/**
 * Imprime (ou salva como PDF pelo diálogo do navegador) o documento inteiro
 * num iframe isolado, sem scripts, com o HTML já sanitizado.
 */
function printFlow(flow: FlowDocument, title: string) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0;visibility:hidden';
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  iframe.srcdoc = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${flow.chapters
    .map((c) => `<section>${c.html}</section>`)
    .join('')}</body></html>`;
  iframe.onload = () => {
    const w = iframe.contentWindow;
    if (!w) return;
    const cleanup = () => setTimeout(() => iframe.remove(), 500);
    w.addEventListener('afterprint', cleanup);
    setTimeout(() => iframe.remove(), 120_000);
    w.focus();
    w.print();
  };
  document.body.appendChild(iframe);
}
