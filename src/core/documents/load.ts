/**
 * Carregamento de documentos para leitura e extração de texto, com as
 * bibliotecas pesadas (PDF.js, mammoth) carregadas sob demanda.
 */
import type { DocumentFormat } from '@/core/database/types';
import { htmlToFlow, htmlToText, jsonToFlow, markdownToFlow, textToFlow, type FlowDocument } from './convert/flow';

export const FLOW_FORMATS: DocumentFormat[] = ['markdown', 'txt', 'json', 'docx', 'odt', 'epub'];

export function isFlowFormat(format: DocumentFormat): boolean {
  return FLOW_FORMATS.includes(format);
}

async function docxToHtml(blob: Blob): Promise<string> {
  const mammoth = (await import('mammoth/mammoth.browser.min.js')).default;
  const result = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() }, { ignoreEmptyParagraphs: true, externalFileAccess: false });
  return result.value;
}

export async function loadFlowDocument(format: DocumentFormat, blob: Blob, title?: string): Promise<FlowDocument> {
  switch (format) {
    case 'markdown':
      return markdownToFlow(await blob.text(), title);
    case 'txt':
      return textToFlow(await blob.text(), title);
    case 'json':
      return jsonToFlow(await blob.text(), title);
    case 'docx':
      return htmlToFlow(await docxToHtml(blob), title);
    case 'odt': {
      const { odtToFlow } = await import('./convert/odt');
      return odtToFlow(blob, title);
    }
    case 'epub': {
      const { parseEpub } = await import('./convert/epub');
      return parseEpub(blob, title);
    }
    default:
      throw new Error(`O formato ${format} não usa o leitor de texto.`);
  }
}

export interface ExtractedText {
  parts: string[];
  pageCount?: number;
  title?: string;
  author?: string;
}

/** Texto máximo guardado no índice por versão. */
export const MAX_INDEX_CHARS = 4_000_000;

export async function extractDocumentText(format: DocumentFormat, blob: Blob): Promise<ExtractedText> {
  if (format === 'pdf') {
    const { openPdf, pdfPageTexts } = await import('./pdf');
    const pdf = await openPdf(await blob.arrayBuffer());
    try {
      const meta = await pdf.getMetadata().catch(() => null);
      const info = (meta?.info ?? {}) as { Title?: string; Author?: string };
      return { parts: await pdfPageTexts(pdf), pageCount: pdf.numPages, title: info.Title?.trim() || undefined, author: info.Author?.trim() || undefined };
    } finally {
      void pdf.loadingTask.destroy();
    }
  }
  if (format === 'markdown' || format === 'txt' || format === 'json') return { parts: [await blob.text()], pageCount: 1 };
  if (format === 'docx') {
    const mammoth = (await import('mammoth/mammoth.browser.min.js')).default;
    const r = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() });
    return { parts: [r.value], pageCount: 1 };
  }
  if (isFlowFormat(format)) {
    const flow = await loadFlowDocument(format, blob);
    try {
      return { parts: flow.chapters.map((c) => htmlToText(c.html)), pageCount: flow.chapters.length, title: flow.title, author: flow.author };
    } finally {
      flow.dispose?.();
    }
  }
  if (format === 'zip') {
    const { listZipEntries } = await import('./zip');
    const entries = await listZipEntries(blob);
    return { parts: [entries.map((e) => e.name).join('\n')] };
  }
  return { parts: [] };
}
