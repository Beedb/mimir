/**
 * Tabelas roláveis dos pacotes (ex.: "d% | Item | Preço").
 *
 * Nada é inventado: a análise só reconhece a estrutura que a própria tabela
 * declara — colunas cujo cabeçalho é um dado (d%, d20, 2d12…) ou colunas de
 * faixas contínuas (01-25, 26-40…). Os resultados são as células da linha
 * sorteada; dados dentro do resultado ("1d6x10 TC") podem ser rolados também.
 */
import { rollDice, type DiceRoller, cryptoRoller } from '@/core/rules-engine';
import type { RuleTable } from '@/core/characters/systemRules';
import { normalizeSearch } from '@/shared/utilities/ids';

const DIE_RE = /^\s*(\d*)\s*d\s*(\d+|%)\s*$/i;
const RANGE_RE = /^\s*(\d{1,3})\s*(?:[-–—]\s*(\d{1,3}))?\s*$/;
const EMPTY_RE = /^\s*(?:—|–|-)?\s*$/;

export interface Subtable {
  id: string;
  label: string;
  /** Dado rolado (ex.: "1d100", "2d12"). */
  dice: { count: number; sides: number };
  rollCol: number;
  resultCols: number[];
  resultHeaders: string[];
  /** Grupos (ex.: ND) → linhas com faixa. Sem coluna de grupo: grupo "". */
  rows: Map<string, { range: [number, number]; cells: string[] }[]>;
}

export interface RollableTable {
  table: RuleTable;
  /** Coluna que agrupa as linhas (ex.: ND na tabela de tesouro), se houver. */
  groupHeader?: string;
  groups: string[];
  subtables: Subtable[];
}

function parseRange(cell: string, sides: number): [number, number] | null {
  const m = cell.match(RANGE_RE);
  if (!m) return null;
  const fix = (s: string) => {
    const n = Number(s);
    // Em d%, "00" vale 100.
    return n === 0 && sides === 100 && /^0+$/.test(s) ? 100 : n;
  };
  const a = fix(m[1]!);
  const b = m[2] !== undefined ? fix(m[2]) : a;
  return a <= b ? [a, b] : null;
}

function dieOf(header: string): { count: number; sides: number } | null {
  const m = header.match(DIE_RE);
  if (!m) return null;
  return { count: m[1] ? Number(m[1]) : 1, sides: m[2] === '%' ? 100 : Number(m[2]) };
}

/** Coluna de faixas contínuas a partir de 1 (cabeçalho sem dado, ex.: "Menor"). */
function rangeColumnSides(rows: string[][], col: number): number | null {
  const ranges: [number, number][] = [];
  let hasSpan = false;
  for (const r of rows) {
    const c = r[col] ?? '';
    if (EMPTY_RE.test(c)) continue;
    const m = c.match(RANGE_RE);
    if (!m) return null;
    if (m[2] !== undefined) hasSpan = true;
    ranges.push([Number(m[1]), m[2] !== undefined ? Number(m[2]) : Number(m[1])]);
  }
  if (!hasSpan || ranges.length < 2) return null;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  if (sorted[0]![0] !== 1) return null;
  for (let i = 1; i < sorted.length; i++) if (sorted[i]![0] !== sorted[i - 1]![1] + 1) return null;
  const max = sorted[sorted.length - 1]![1];
  return max === 0 ? 100 : max;
}

/** Analisa uma tabela; devolve null se ela não tiver colunas roláveis. */
export function analyzeTable(table: RuleTable): RollableTable | null {
  let header = table.columns.map((c) => c.trim());
  let data = table.rows.map((r) => r.cells.map((c) => c.trim()));
  // Algumas tabelas trazem o cabeçalho real na primeira linha ("d% | Arma").
  const dieHeaderRow =
    !header.some((h) => DIE_RE.test(h)) &&
    !!data[0]?.some((c, i) => DIE_RE.test(c) && data.slice(1).filter((r) => RANGE_RE.test(r[i] ?? '')).length >= Math.max(2, (data.length - 1) * 0.6));
  if (dieHeaderRow && data[0]) {
    const first = data[0];
    header = header.map((h, i) => (DIE_RE.test(first[i] ?? '') ? first[i]! : /^coluna \d+$/i.test(h) ? (first[i] ?? h) : first[i] && first[i] !== h ? first[i]! : h));
    data = data.slice(1);
  }
  const width = Math.max(header.length, ...data.map((r) => r.length));
  const dice: ({ count: number; sides: number } | null)[] = [];
  for (let c = 0; c < width; c++) {
    const d = dieOf(header[c] ?? '');
    if (d) dice.push(d);
    else {
      const sides = c === 0 && data.every((r) => EMPTY_RE.test(r[0] ?? '') || RANGE_RE.test(r[0] ?? '')) ? rangeColumnSides(data, c) : c > 0 ? rangeColumnSides(data, c) : null;
      dice.push(sides ? { count: 1, sides } : null);
    }
  }
  const rollCols = dice.map((d, i) => (d ? i : -1)).filter((i) => i >= 0);
  if (!rollCols.length) return null;

  // Coluna de grupo: a primeira, quando não é rolável e há colunas roláveis depois.
  const groupCol = dice[0] ? undefined : 0;
  const groupOf: string[] = [];
  let current = '';
  for (const r of data) {
    if (groupCol !== undefined && (r[groupCol] ?? '').trim()) current = r[groupCol]!.trim();
    groupOf.push(groupCol === undefined ? '' : current);
  }
  const groups = [...new Set(groupOf)];

  const raw: Subtable[] = [];
  for (const rc of rollCols) {
    let k = rc + 1;
    while (k < width && dice[k]) k++;
    const resultCols: number[] = [];
    for (; k < width && !dice[k]; k++) if (k !== groupCol) resultCols.push(k);
    if (!resultCols.length) continue;
    const d = dice[rc]!;
    const rows = new Map<string, { range: [number, number]; cells: string[] }[]>();
    data.forEach((r, i) => {
      const range = parseRange(r[rc] ?? '', d.sides);
      if (!range) return;
      const g = groupOf[i]!;
      if (!rows.has(g)) rows.set(g, []);
      rows.get(g)!.push({ range, cells: resultCols.map((c) => r[c] ?? '') });
    });
    if (![...rows.values()].some((l) => l.length)) continue;
    const resultHeaders = resultCols.map((c) => header[c] ?? '');
    const label = dieOf(header[rc] ?? '') ? resultHeaders.filter(Boolean).join(' / ') || table.title : header[rc]!;
    raw.push({ id: `c${rc}`, label, dice: d, rollCol: rc, resultCols, resultHeaders, rows });
  }
  // Listas em duas colunas ("d% | Item | d% | Item") viram uma só.
  const subtables: Subtable[] = [];
  for (const st of raw) {
    const same = subtables.find((x) => normalizeSearch(x.resultHeaders.join('|')) === normalizeSearch(st.resultHeaders.join('|')) && x.dice.sides === st.dice.sides && x.dice.count === st.dice.count && !!dieOf(header[x.rollCol] ?? '') && !!dieOf(header[st.rollCol] ?? ''));
    if (same && groupCol === undefined) {
      for (const [g, list] of st.rows) same.rows.set(g, [...(same.rows.get(g) ?? []), ...list]);
    } else subtables.push(st);
  }
  if (!subtables.length) return null;
  return { table, groupHeader: groupCol !== undefined ? header[groupCol] : undefined, groups, subtables };
}

export function rollableTables(tables: RuleTable[]): RollableTable[] {
  return tables.map(analyzeTable).filter((t): t is RollableTable => !!t);
}

export interface DiceExpansion {
  text: string;
  value: number;
  detail: string;
}

export interface TableRollResult {
  tableId: string;
  tableTitle: string;
  subtable: string;
  group: string;
  dice: string;
  roll: number;
  rolls: number[];
  cells: { header: string; value: string; expansions: DiceExpansion[] }[];
  /** Tabelas citadas no resultado ("Veja a Tabela 8-9"). */
  references: string[];
}

/** Rola os dados citados num texto de resultado: "1d6x10 TC", "2d4x1.000", "4d4". */
export function expandDiceText(text: string, roller: DiceRoller = cryptoRoller): DiceExpansion[] {
  const out: DiceExpansion[] = [];
  // Só quando o resultado É uma quantidade a rolar ("2d6x10 TC", "4d4 (10)"), não um efeito ("+1d6 de dano").
  const re = /^\s*(\d+)\s*d\s*(\d+)(?:\s*([+-])\s*(\d+)(?!\s*d))?(?:\s*[x×*]\s*([\d.]+))?/i;
  const one = text.match(re);
  for (const m of one ? [one] : []) {
    const count = Number(m[1]);
    const sides = Number(m[2]);
    if (!count || !sides || count > 100 || sides > 1000) continue;
    const r = rollDice(count, sides, roller);
    let value = r.total;
    let detail = `${count}d${sides} [${r.rolls.join(', ')}]`;
    if (m[3] && m[4]) {
      value += (m[3] === '-' ? -1 : 1) * Number(m[4]);
      detail += ` ${m[3]} ${m[4]}`;
    }
    if (m[5]) {
      const mult = Number(m[5].replace(/\./g, ''));
      value *= mult;
      detail += ` × ${mult.toLocaleString('pt-BR')}`;
    }
    out.push({ text: m[0], value, detail });
  }
  return out;
}

export function tableReferences(text: string): string[] {
  return [...text.matchAll(/Tabela\s+(\d+-\d+)/gi)].map((m) => `tabela-${m[1]}`);
}

/** Rola uma subtabela (e grupo, se houver). */
export function rollTable(rt: RollableTable, subtableId: string, group = '', roller: DiceRoller = cryptoRoller, rollDiceInResults = true): TableRollResult {
  const st = rt.subtables.find((s) => s.id === subtableId) ?? rt.subtables[0]!;
  const g = st.rows.has(group) ? group : ([...st.rows.keys()][0] ?? '');
  const rows = st.rows.get(g) ?? [];
  const r = rollDice(st.dice.count, st.dice.sides, roller);
  const row = rows.find((x) => r.total >= x.range[0] && r.total <= x.range[1]);
  const cells = (row?.cells ?? []).map((value, i) => ({
    header: st.resultHeaders[i] ?? '',
    value,
    expansions: rollDiceInResults ? expandDiceText(value, roller) : [],
  }));
  return {
    tableId: rt.table.id,
    tableTitle: rt.table.title,
    subtable: st.label,
    group: g,
    dice: st.dice.sides === 100 && st.dice.count === 1 ? 'd%' : `${st.dice.count}d${st.dice.sides}`,
    roll: r.total,
    rolls: r.rolls,
    cells,
    references: [...new Set(cells.flatMap((c) => tableReferences(c.value)))],
  };
}

/** Resultado em Markdown (para salvar na biblioteca pessoal). */
export function tableResultMarkdown(r: TableRollResult): string {
  const lines = [`**${r.tableTitle}** — ${r.subtable}${r.group ? ` (${r.group})` : ''}`, '', `Rolagem: ${r.dice} = ${r.roll}`, ''];
  for (const c of r.cells) {
    const exp = c.expansions.map((e) => ` → ${e.text} = ${e.value.toLocaleString('pt-BR')}`).join('');
    lines.push(`- ${c.header ? `**${c.header}:** ` : ''}${c.value || '—'}${exp}`);
  }
  return lines.join('\n');
}
