import type { AnnotationColor, AnnotationRecord, Locator } from '@/core/database/types';

export interface TocEntry {
  label: string;
  locator: Locator;
  /** Âncora (id) no capítulo, para leitores de texto. */
  anchor?: string;
  level: number;
}

export interface ReaderInfo {
  toc: TocEntry[];
  /** Páginas (PDF) ou capítulos (EPUB). */
  total: number;
  unit: 'página' | 'capítulo' | null;
  /** O leitor permite destacar trechos selecionados. */
  canHighlight: boolean;
  /** O leitor permite imprimir/salvar como PDF. */
  canPrint: boolean;
  /** Zoom em porcentagem (PDF e imagens); texto usa tamanho de fonte. */
  zoomable: boolean;
}

export interface SelectionInfo {
  quote: string;
  occurrence: number;
  locator: Locator;
}

export interface ReaderHandle {
  goTo(locator: Locator, opts?: { annotation?: AnnotationRecord; anchor?: string }): void;
  /** Inicia uma busca; devolve o total de ocorrências. */
  search(query: string): Promise<number>;
  /** Vai para a ocorrência `index` (0..total-1) da busca atual. */
  showHit(index: number): void;
  clearSearch(): void;
  /** Trecho selecionado pelo usuário, se houver. */
  selection(): SelectionInfo | null;
  zoom(delta: number | 'fit'): void;
  print?(): void;
}

export interface ReaderLocation {
  locator: Locator;
  /** Página/capítulo atual (1-based) para exibição. */
  position: number;
  progress: number;
}

export interface ReaderProps {
  blob: Blob;
  title: string;
  initial: Locator | null;
  /** Anotações desta versão. */
  annotations: AnnotationRecord[];
  /** Anotação em foco (clicada no painel). */
  focus?: AnnotationRecord | null;
  onReady(info: ReaderInfo): void;
  onLocation(loc: ReaderLocation): void;
  onError(message: string): void;
}

export const HIGHLIGHT_COLORS: AnnotationColor[] = ['gold', 'red', 'green', 'blue'];

export function highlightName(color: AnnotationColor | undefined) {
  return `mimir-hl-${color ?? 'gold'}`;
}
