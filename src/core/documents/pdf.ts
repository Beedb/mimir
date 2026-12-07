/**
 * Integração com o PDF.js. Scripts embutidos em PDFs nunca são executados
 * (sem sandbox de scripting, sem XFA). Recursos auxiliares (CMaps, fontes
 * padrão, WASM) vêm de public/pdfjs — funcionam offline.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

type PdfJs = typeof import('pdfjs-dist');
let loader: Promise<PdfJs> | null = null;

export function loadPdfJs(): Promise<PdfJs> {
  loader ??= (async () => {
    const lib = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  })();
  return loader;
}

function assetBase(): string {
  return new URL(`${import.meta.env.BASE_URL}pdfjs/`, window.location.href).href;
}

export async function openPdf(data: Uint8Array | ArrayBuffer): Promise<PDFDocumentProxy> {
  const lib = await loadPdfJs();
  const base = assetBase();
  const task = lib.getDocument({
    // Cópia: o PDF.js transfere o buffer para o worker.
    data: data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0)),
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    enableXfa: false,
    isOffscreenCanvasSupported: true,
  });
  return task.promise;
}

export interface PdfOutlineItem {
  title: string;
  page: number | null;
  items: PdfOutlineItem[];
}

export async function pdfOutline(pdf: PDFDocumentProxy): Promise<PdfOutlineItem[]> {
  const outline = await pdf.getOutline().catch(() => null);
  if (!outline) return [];
  const resolve = async (dest: unknown): Promise<number | null> => {
    try {
      const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : (dest as unknown[] | null);
      const ref = explicit?.[0];
      if (ref == null) return null;
      if (typeof ref === 'number') return ref + 1;
      return (await pdf.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1;
    } catch {
      return null;
    }
  };
  const walk = async (items: typeof outline): Promise<PdfOutlineItem[]> =>
    Promise.all(items.map(async (it) => ({ title: it.title, page: await resolve(it.dest), items: await walk(it.items ?? []) })));
  return walk(outline);
}

/** Texto de cada página (busca, comparação e exportação). */
export async function pdfPageTexts(pdf: PDFDocumentProxy, opts: { maxPages?: number; signal?: AbortSignal } = {}): Promise<string[]> {
  const total = Math.min(pdf.numPages, opts.maxPages ?? 5000);
  const out: string[] = [];
  for (let i = 1; i <= total; i++) {
    if (opts.signal?.aborted) break;
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let text = '';
    for (const item of tc.items) {
      if (!('str' in item)) continue;
      text += item.str;
      if (item.hasEOL) text += '\n';
      else if (item.str && !item.str.endsWith(' ')) text += ' ';
    }
    out.push(text.replace(/[ \t]+\n/g, '\n').trim());
    page.cleanup();
  }
  return out;
}
