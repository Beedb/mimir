/**
 * Leitor de PDF paginado: páginas renderizadas sob demanda (só as visíveis),
 * camada de texto para seleção/busca/destaques, zoom e sumário do PDF.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { AnnotationRecord, Locator } from '@/core/database/types';
import { openPdf, pdfOutline, pdfPageTexts, type PdfOutlineItem } from '@/core/documents/pdf';
import { clearHighlights, countInText, findTextRanges, occurrenceOf, setHighlight } from '@/shared/utilities/textRanges';
import { HIGHLIGHT_COLORS, highlightName, type ReaderHandle, type ReaderProps, type TocEntry } from './types';
import s from './reader.module.css';

const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const GAP = 16;
type SearchState = { q: string; hits: { page: number; index: number }[]; active: number; scrollPending?: boolean };

interface PageState {
  rendered: number; // escala renderizada (0 = não renderizada)
  textLayer?: HTMLDivElement;
}

export const PdfReader = forwardRef<ReaderHandle, ReaderProps>(function PdfReader({ blob, initial, annotations, focus, onReady, onLocation, onError }, ref) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [base, setBase] = useState<{ w: number; h: number } | null>(null);
  const [scale, setScale] = useState<number | null>(null);
  const pagesRef = useRef<Map<number, PageState>>(new Map());
  const pageEls = useRef<Map<number, HTMLDivElement>>(new Map());
  const sizes = useRef<Map<number, { w: number; h: number }>>(new Map());
  const textsRef = useRef<string[] | null>(null);
  const searchRef = useRef<SearchState>({ q: '', hits: [], active: -1 });
  const currentPage = useRef(1);
  const pendingGoto = useRef<{ page: number; scroll?: number; annotation?: AnnotationRecord } | null>(null);
  const annRef = useRef(annotations);
  annRef.current = annotations;

  // Abrir documento.
  useEffect(() => {
    let alive = true;
    let doc: PDFDocumentProxy | null = null;
    (async () => {
      try {
        doc = await openPdf(await blob.arrayBuffer());
        if (!alive) return void doc.loadingTask.destroy();
        const p1 = await doc.getPage(1);
        const vp = p1.getViewport({ scale: 1 });
        setBase({ w: vp.width, h: vp.height });
        sizes.current.set(1, { w: vp.width, h: vp.height });
        setPdf(doc);
        const outline = await pdfOutline(doc);
        const toc: TocEntry[] = [];
        const walk = (items: PdfOutlineItem[], level: number) => {
          for (const it of items) {
            if (it.page) toc.push({ label: it.title, locator: { page: it.page }, level });
            walk(it.items, level + 1);
          }
        };
        walk(outline, 1);
        onReady({ toc, total: doc.numPages, unit: 'página', canHighlight: true, canPrint: false, zoomable: true });
      } catch (e) {
        const msg = (e as Error).name === 'PasswordException' ? 'PDF protegido por senha — não suportado.' : `Não foi possível abrir o PDF: ${(e as Error).message}`;
        onError(msg);
      }
    })();
    return () => {
      alive = false;
      void doc?.loadingTask.destroy();
      clearHighlights('mimir-search', 'mimir-search-active', 'mimir-hl-focus', ...HIGHLIGHT_COLORS.map(highlightName));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  // Escala inicial: ajustar à largura.
  const fitScale = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !base) return 1;
    const avail = el.clientWidth - 48;
    return Math.max(0.3, Math.min(3, avail / base.w));
  }, [base]);

  useEffect(() => {
    if (base && scale === null) {
      setScale(Math.min(fitScale(), 1.5));
      pendingGoto.current = initial?.page ? { page: initial.page, scroll: initial.scroll } : null;
    }
  }, [base, scale, fitScale, initial]);

  const sizeOf = (n: number) => sizes.current.get(n) ?? base!;

  const applyHighlights = useCallback(() => {
    const byColor = new Map<string, Range[]>();
    const focusRanges: Range[] = [];
    for (const [n, st] of pagesRef.current) {
      if (!st.textLayer) continue;
      for (const a of annRef.current) {
        if (a.kind !== 'highlight' || a.locator.page !== n || !a.quote) continue;
        const r = findTextRanges(st.textLayer, a.quote, { normalize: false, separateNodes: true })[a.occurrence ?? 0];
        if (!r) continue;
        const name = highlightName(a.color);
        byColor.set(name, [...(byColor.get(name) ?? []), r]);
        if (focus?.id === a.id) focusRanges.push(r);
      }
    }
    for (const c of HIGHLIGHT_COLORS) setHighlight(highlightName(c), byColor.get(highlightName(c)) ?? []);
    setHighlight('mimir-hl-focus', focusRanges);
    // Busca
    const sr = searchRef.current;
    if (sr.q) {
      const all: Range[] = [];
      let active: Range | null = null;
      for (const [n, st] of pagesRef.current) {
        if (!st.textLayer) continue;
        const ranges = findTextRanges(st.textLayer, sr.q, { separateNodes: true });
        all.push(...ranges);
        const hit = sr.hits[sr.active];
        if (hit && hit.page === n) active = ranges[hit.index] ?? null;
      }
      setHighlight('mimir-search', all);
      setHighlight('mimir-search-active', active ? [active] : []);
    } else clearHighlights('mimir-search', 'mimir-search-active');
  }, [focus]);

  useEffect(() => {
    applyHighlights();
  }, [annotations, focus, applyHighlights]);

  // Renderização de uma página.
  const renderPage = useCallback(
    async (n: number) => {
      if (!pdf || !scale) return;
      const host = pageEls.current.get(n);
      if (!host) return;
      const st = pagesRef.current.get(n) ?? { rendered: 0 };
      if (st.rendered === scale) return;
      st.rendered = scale;
      pagesRef.current.set(n, st);
      let page: PDFPageProxy;
      try {
        page = await pdf.getPage(n);
      } catch {
        return;
      }
      const vp = page.getViewport({ scale });
      const raw = page.getViewport({ scale: 1 });
      if (!sizes.current.has(n) || sizes.current.get(n)!.w !== raw.width) {
        sizes.current.set(n, { w: raw.width, h: raw.height });
        host.style.width = `${vp.width}px`;
        host.style.height = `${vp.height}px`;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = `${vp.width}px`;
      canvas.style.height = `${vp.height}px`;
      canvas.className = s.pdfCanvas ?? '';
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      try {
        await page.render({ canvas, canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
      } catch {
        return;
      }
      if (pagesRef.current.get(n)?.rendered !== scale) return; // zoom mudou durante a renderização
      const textDiv = document.createElement('div');
      textDiv.className = `textLayer ${s.textLayer}`;
      host.style.setProperty('--total-scale-factor', String(scale));
      host.style.setProperty('--scale-factor', String(scale));
      host.replaceChildren(canvas, textDiv);
      try {
        const { TextLayer } = await import('pdfjs-dist');
        const tl = new TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport: vp });
        await tl.render();
      } catch {
        /* página sem texto */
      }
      st.textLayer = textDiv;
      page.cleanup();
      applyHighlights();
      const pg = pendingGoto.current;
      if (pg?.annotation && pg.page === n) {
        const a = pg.annotation;
        const r = a.quote ? findTextRanges(textDiv, a.quote, { normalize: false, separateNodes: true })[a.occurrence ?? 0] : undefined;
        if (r) scrollToRange(r);
        pendingGoto.current = null;
      }
      const sr = searchRef.current;
      const hit = sr.hits[sr.active];
      if (sr.q && hit?.page === n && sr.scrollPending) {
        const r = findTextRanges(textDiv, sr.q, { separateNodes: true })[hit.index];
        if (r) scrollToRange(r);
        sr.scrollPending = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pdf, scale, applyHighlights],
  );

  const scrollToRange = (r: Range) => {
    const el = scrollRef.current;
    if (!el) return;
    const rect = r.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    el.scrollTo({ top: el.scrollTop + rect.top - box.top - el.clientHeight / 3 });
  };

  // Observa páginas visíveis.
  useEffect(() => {
    if (!pdf || !scale) return;
    const root = scrollRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) void renderPage(Number((e.target as HTMLElement).dataset.page));
      },
      { root, rootMargin: '600px 0px' },
    );
    pageEls.current.forEach((el) => io.observe(el));
    // Liberar páginas distantes (memória).
    const onScroll = () => {
      const top = root.scrollTop;
      const mid = top + root.clientHeight / 3;
      let cur = 1;
      for (const [n, el] of pageEls.current) {
        if (el.offsetTop <= mid) cur = Math.max(cur, n);
      }
      if (cur !== currentPage.current) currentPage.current = cur;
      const el = pageEls.current.get(cur);
      const within = el ? Math.min(1, Math.max(0, (top - el.offsetTop) / Math.max(1, el.offsetHeight))) : 0;
      onLocation({ locator: { page: cur, scroll: Number(within.toFixed(3)) }, position: cur, progress: (cur - 1 + within) / pdf.numPages });
      for (const [n, st] of pagesRef.current) {
        if (Math.abs(n - cur) > 12 && st.rendered) {
          st.rendered = 0;
          st.textLayer = undefined;
          pageEls.current.get(n)?.replaceChildren();
        }
      }
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    // Posição inicial / pendente.
    requestAnimationFrame(() => {
      const pg = pendingGoto.current;
      if (pg) {
        const el = pageEls.current.get(pg.page);
        if (el) root.scrollTop = el.offsetTop + (pg.scroll ?? 0) * el.offsetHeight - (pg.scroll ? 0 : 8);
        if (!pg.annotation) pendingGoto.current = null;
      }
      onScroll();
    });
    return () => {
      io.disconnect();
      root.removeEventListener('scroll', onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, scale, renderPage]);

  const goToPage = (page: number, scroll = 0) => {
    const root = scrollRef.current;
    const el = pageEls.current.get(page);
    if (root && el) root.scrollTop = el.offsetTop + scroll * el.offsetHeight - (scroll ? 0 : 8);
  };

  const changeScale = (next: number) => {
    const root = scrollRef.current;
    const page = currentPage.current;
    const el = pageEls.current.get(page);
    const within = root && el ? (root.scrollTop - el.offsetTop) / Math.max(1, el.offsetHeight) : 0;
    pendingGoto.current = { page, scroll: Math.max(0, within) };
    setScale(Number(next.toFixed(3)));
  };

  useImperativeHandle(
    ref,
    (): ReaderHandle => ({
      goTo(l, opts) {
        if (!pdf) return;
        const page = Math.min(Math.max(1, l.page ?? 1), pdf.numPages);
        if (opts?.annotation) pendingGoto.current = { page, annotation: opts.annotation };
        goToPage(page, opts?.annotation ? 0 : (l.scroll ?? 0));
        const st = pagesRef.current.get(page);
        if (opts?.annotation && st?.textLayer && opts.annotation.quote) {
          const r = findTextRanges(st.textLayer, opts.annotation.quote, { normalize: false, separateNodes: true })[opts.annotation.occurrence ?? 0];
          if (r) scrollToRange(r);
          pendingGoto.current = null;
        }
      },
      async search(query) {
        if (!pdf) return 0;
        textsRef.current ??= await pdfPageTexts(pdf);
        const hits: { page: number; index: number }[] = [];
        textsRef.current.forEach((t, i) => {
          const n = countInText(t, query);
          for (let k = 0; k < n; k++) hits.push({ page: i + 1, index: k });
        });
        searchRef.current = { q: query, hits, active: -1 };
        applyHighlights();
        return hits.length;
      },
      showHit(index) {
        const sr = searchRef.current;
        const hit = sr.hits[index];
        if (!hit) return;
        sr.active = index;
        const st = pagesRef.current.get(hit.page);
        if (st?.textLayer) {
          applyHighlights();
          const r = findTextRanges(st.textLayer, sr.q, { separateNodes: true })[hit.index];
          if (r) scrollToRange(r);
          else goToPage(hit.page);
        } else {
          sr.scrollPending = true;
          goToPage(hit.page);
        }
      },
      clearSearch() {
        searchRef.current = { q: '', hits: [], active: -1 };
        applyHighlights();
      },
      selection() {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        const range = sel.getRangeAt(0);
        for (const [n, st] of pagesRef.current) {
          if (st.textLayer?.contains(range.startContainer)) {
            const occ = occurrenceOf(st.textLayer, range, { separateNodes: true });
            if (!occ) return null;
            return { ...occ, locator: { page: n } as Locator };
          }
        }
        return null;
      },
      zoom(delta) {
        if (!scale) return;
        if (delta === 'fit') return changeScale(fitScale());
        const idx = ZOOMS.findIndex((z) => z >= scale - 0.001);
        const next = delta > 0 ? ZOOMS[Math.min(ZOOMS.length - 1, (ZOOMS[idx] === scale ? idx : idx - 1) + 1)] : ZOOMS[Math.max(0, (idx < 0 ? ZOOMS.length : idx) - 1)];
        changeScale(next ?? scale);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pdf, scale, fitScale, applyHighlights],
  );

  if (!pdf || !base || !scale) return <div className={s.loading}>Abrindo PDF…</div>;

  return (
    <div ref={scrollRef} className={s.pdfScroll} tabIndex={0} aria-label="Páginas do PDF" data-zoom={Math.round(scale * 100)}>
      <div className={s.pdfPages} style={{ gap: GAP }}>
        {Array.from({ length: pdf.numPages }, (_, i) => {
          const n = i + 1;
          const sz = sizeOf(n);
          return (
            <div
              key={n}
              data-page={n}
              className={s.pdfPage}
              aria-label={`Página ${n}`}
              ref={(el) => {
                if (el) pageEls.current.set(n, el);
                else pageEls.current.delete(n);
              }}
              style={{ width: sz.w * scale, height: sz.h * scale }}
            />
          );
        })}
      </div>
    </div>
  );
});
