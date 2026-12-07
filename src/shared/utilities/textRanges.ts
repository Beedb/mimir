/**
 * Localiza trechos de texto dentro de um elemento, atravessando nós (o texto
 * pode estar dividido em vários <span>, como na camada de texto do PDF).
 * Busca opcionalmente sem diferenciar maiúsculas e acentos.
 */
const COMBINING = /[̀-ͯ]/g;

interface Mapping {
  text: string;
  /** Para cada caractere de `text`: nó e deslocamento original. */
  nodes: Text[];
  offsets: number[];
}

/**
 * `separateNodes`: insere um espaço virtual entre nós de texto consecutivos
 * quando não houver espaço (camada de texto do PDF, em que cada trecho é um
 * <span> posicionado).
 */
function buildMapping(root: Node, normalize: boolean, separateNodes = false): Mapping {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = '';
  const nodes: Text[] = [];
  const offsets: number[] = [];
  let lastWasSpace = false;
  let prev: Text | null = null;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const value = n.data;
    if (separateNodes && prev && text.length && !lastWasSpace && value && !/^\s/.test(value)) {
      text += ' ';
      nodes.push(prev);
      offsets.push(Math.max(0, prev.data.length - 1));
      lastWasSpace = true;
    }
    prev = n;
    for (let i = 0; i < value.length; i++) {
      let ch = value[i]!;
      if (/\s/.test(ch)) {
        // Espaços consecutivos contam como um (o PDF e o HTML variam muito aqui).
        if (lastWasSpace) continue;
        ch = ' ';
        lastWasSpace = true;
      } else lastWasSpace = false;
      const out = normalize ? ch.normalize('NFD').replace(COMBINING, '').toLowerCase() : ch;
      for (const c of out) {
        text += c;
        nodes.push(n);
        offsets.push(i);
      }
    }
  }
  return { text, nodes, offsets };
}

export function normalizeQuery(q: string, normalize: boolean): string {
  const collapsed = q.replace(/\s+/g, ' ').trim();
  return normalize ? collapsed.normalize('NFD').replace(COMBINING, '').toLowerCase() : collapsed;
}

/** Retorna os intervalos (Range) de todas as ocorrências de `query` em `root`. */
export function findTextRanges(root: Node, query: string, opts: { normalize?: boolean; limit?: number; separateNodes?: boolean } = {}): Range[] {
  const normalize = opts.normalize ?? true;
  const q = normalizeQuery(query, normalize);
  if (!q) return [];
  const map = buildMapping(root, normalize, opts.separateNodes);
  const ranges: Range[] = [];
  let from = 0;
  const limit = opts.limit ?? 5000;
  while (ranges.length < limit) {
    const idx = map.text.indexOf(q, from);
    if (idx < 0) break;
    const end = idx + q.length - 1;
    const range = document.createRange();
    range.setStart(map.nodes[idx]!, map.offsets[idx]!);
    range.setEnd(map.nodes[end]!, map.offsets[end]! + 1);
    ranges.push(range);
    from = idx + Math.max(q.length, 1);
  }
  return ranges;
}

/** Índice da ocorrência de `range` entre as ocorrências do seu próprio texto em `root`. */
export function occurrenceOf(root: Node, range: Range, opts: { separateNodes?: boolean } = {}): { quote: string; occurrence: number } | null {
  // Texto selecionado com a mesma regra de espaços usada na busca.
  const frag = range.cloneContents();
  const quote = normalizeQuery(buildMapping(frag, false, opts.separateNodes).text, false);
  if (!quote) return null;
  const all = findTextRanges(root, quote, { normalize: false, separateNodes: opts.separateNodes });
  // A ocorrência certa é a última que começa antes (ou no) início da seleção.
  let occurrence = 0;
  all.forEach((r, i) => {
    if (r.compareBoundaryPoints(Range.START_TO_START, range) <= 0) occurrence = i;
  });
  return { quote, occurrence };
}

/** Conta ocorrências em texto simples, com a mesma normalização da busca no DOM. */
export function countInText(text: string, query: string): number {
  const q = normalizeQuery(query, true);
  if (!q) return 0;
  const t = normalizeQuery(text, true);
  let n = 0;
  for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) n++;
  return n;
}

/** Suporte à CSS Custom Highlight API (destaques sem alterar o DOM). */
export function highlightsSupported(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
}

export function setHighlight(name: string, ranges: Range[]) {
  if (!highlightsSupported()) return;
  if (!ranges.length) CSS.highlights.delete(name);
  else CSS.highlights.set(name, new Highlight(...ranges));
}

export function clearHighlights(...names: string[]) {
  if (!highlightsSupported()) return;
  for (const n of names) CSS.highlights.delete(n);
}
