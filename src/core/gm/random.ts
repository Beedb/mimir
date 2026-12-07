/**
 * Sorteios das ferramentas do mestre: listas pessoais (com peso), combinações
 * por modelo ("{nomes} de {lugares}") e assuntos dos pacotes por filtro.
 * Usa o rolador do motor de regras (criptográfico por padrão, determinístico em testes).
 */
import { cryptoRoller, rollFormula, type DiceRoller } from '@/core/rules-engine';
import type { ResolvedContent } from '@/core/packages/repository';
import { normalizeSearch } from '@/shared/utilities/ids';
import type { ListItem, RandomListRecord } from './types';

/** Inteiro uniforme em [0, n). */
export function randomIndex(n: number, roller: DiceRoller = cryptoRoller): number {
  return n <= 0 ? -1 : roller.roll(n) - 1;
}

/** Sorteia `count` itens respeitando pesos; com `unique`, sem repetição. */
export function weightedPick<T extends { weight?: number }>(items: T[], count = 1, opts: { unique?: boolean; roller?: DiceRoller } = {}): T[] {
  const roller = opts.roller ?? cryptoRoller;
  const pool = items.filter((i) => (i.weight ?? 1) > 0);
  const out: T[] = [];
  const max = opts.unique ? Math.min(count, pool.length) : count;
  while (out.length < max && pool.length) {
    // Pesos inteiros: rola 1..total e acha a faixa (como numa tabela d%).
    const weights = pool.map((i) => Math.max(1, Math.round(i.weight ?? 1)));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = roller.roll(total);
    let idx = 0;
    for (; idx < pool.length; idx++) {
      r -= weights[idx]!;
      if (r <= 0) break;
    }
    const item = pool[Math.min(idx, pool.length - 1)]!;
    out.push(item);
    if (opts.unique) pool.splice(pool.indexOf(item), 1);
  }
  return out;
}

/** Converte texto (uma linha por item; "texto | peso" opcional) em itens. */
export function parseListText(text: string, makeId: () => string): ListItem[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 5000)
    .map((l) => {
      const m = l.match(/^(.*?)\s*\|\s*(\d+(?:[.,]\d+)?)\s*$/);
      return { id: makeId(), text: (m ? m[1]! : l).slice(0, 2000), weight: m ? Math.max(0, Number(m[2]!.replace(',', '.'))) : 1 };
    });
}

export function listToText(items: ListItem[]): string {
  return items.map((i) => (i.weight !== 1 ? `${i.text} | ${i.weight}` : i.text)).join('\n');
}

export interface TemplatePart {
  placeholder: string;
  value: string;
  source: string;
}

export class TemplateError extends Error {}

/**
 * Expande um modelo. Marcadores:
 * - `{nome da lista}` → item sorteado da lista (nome ou id, sem diferenciar acentos/maiúsculas);
 * - `{1d6}`, `{2d4+1}` → rolagem.
 * Itens podem conter marcadores (até 4 níveis).
 */
export function expandTemplate(template: string, lists: RandomListRecord[], roller: DiceRoller = cryptoRoller): { text: string; parts: TemplatePart[] } {
  const byKey = new Map<string, RandomListRecord>();
  for (const l of lists) {
    byKey.set(normalizeSearch(l.name), l);
    byKey.set(l.id, l);
  }
  const parts: TemplatePart[] = [];
  const expand = (text: string, depth: number): string =>
    text.replace(/\{([^{}]{1,120})\}/g, (whole, raw: string) => {
      const key = raw.trim();
      const list = byKey.get(key) ?? byKey.get(normalizeSearch(key));
      if (list) {
        const [item] = weightedPick(list.items, 1, { roller });
        if (!item) throw new TemplateError(`A lista "${list.name}" está vazia.`);
        const value = depth < 4 ? expand(item.text, depth + 1) : item.text;
        parts.push({ placeholder: whole, value, source: list.name });
        return value;
      }
      if (/\d*d\d+/i.test(key)) {
        try {
          const r = rollFormula(key, { roller });
          parts.push({ placeholder: whole, value: String(r.total), source: `rolagem ${key}` });
          return String(r.total);
        } catch (e) {
          throw new TemplateError(`Rolagem inválida em ${whole}: ${(e as Error).message}`);
        }
      }
      throw new TemplateError(`Lista não encontrada: ${whole}.`);
    });
  return { text: expand(template, 0), parts };
}

/** Listas citadas num modelo que não existem. */
export function missingLists(template: string, lists: RandomListRecord[]): string[] {
  const keys = new Set([...lists.map((l) => normalizeSearch(l.name)), ...lists.map((l) => l.id)]);
  return [...template.matchAll(/\{([^{}]{1,120})\}/g)]
    .map((m) => m[1]!.trim())
    .filter((k) => !/\d*d\d+/i.test(k) && !keys.has(k) && !keys.has(normalizeSearch(k)));
}

// ---------- Assuntos dos pacotes ----------

export interface ContentFilter {
  types: string[];
  categories?: string[];
  /** Campo estruturado → valores aceitos (comparação sem acentos; contém). */
  fields?: Record<string, string>;
  /** Campo estruturado → valor exato (sem acentos/maiúsculas), ex.: ND "1" não casa com "1/4". */
  exactFields?: Record<string, string>;
  tag?: string;
  text?: string;
  /** Texto procurado em qualquer parte dos dados (título, etiquetas, categoria, campos). */
  any?: string;
}

export function filterContents(all: ResolvedContent[], f: ContentFilter): ResolvedContent[] {
  const text = f.text ? normalizeSearch(f.text) : '';
  const tag = f.tag ? normalizeSearch(f.tag) : '';
  const any = f.any ? normalizeSearch(f.any) : '';
  return all.filter((c) => {
    if (f.types.length && !f.types.includes(c.type)) return false;
    if (f.categories?.length && !f.categories.includes(c.category)) return false;
    if (tag && !(c.data.tags ?? []).some((t) => normalizeSearch(t).includes(tag))) return false;
    if (text && !normalizeSearch(`${c.title} ${c.data.summary ?? ''}`).includes(text)) return false;
    for (const [k, v] of Object.entries(f.exactFields ?? {})) {
      if (!v.trim()) continue;
      const val = c.data.mechanics?.fields?.[k];
      const vals = (Array.isArray(val) ? val : [val]).map((x) => normalizeSearch(String(x ?? '')));
      if (!vals.includes(normalizeSearch(v))) return false;
    }
    if (any) {
      const blob = normalizeSearch([c.title, c.category, ...(c.data.tags ?? []), ...Object.values(c.data.mechanics?.fields ?? {}).map((x) => (Array.isArray(x) ? x.join(' ') : String(x ?? '')))].join(' '));
      if (!blob.includes(any)) return false;
    }
    for (const [k, v] of Object.entries(f.fields ?? {})) {
      if (!v.trim()) continue;
      const val = c.data.mechanics?.fields?.[k];
      const s = Array.isArray(val) ? val.join(' ') : String(val ?? '');
      if (!normalizeSearch(s).includes(normalizeSearch(v))) return false;
    }
    return true;
  });
}

export function pickContents(all: ResolvedContent[], f: ContentFilter, count: number, roller: DiceRoller = cryptoRoller): ResolvedContent[] {
  return weightedPick(
    filterContents(all, f).map((c) => ({ c, weight: 1 })),
    count,
    { unique: true, roller },
  ).map((x) => x.c);
}

/** Valores distintos de um campo estruturado (para filtros). */
export function fieldValues(all: ResolvedContent[], type: string, key: string, limit = 80): string[] {
  const set = new Set<string>();
  for (const c of all) {
    if (c.type !== type) continue;
    const v = c.data.mechanics?.fields?.[key];
    if (typeof v === 'string' && v.trim()) set.add(v.trim());
    else if (typeof v === 'number') set.add(String(v));
    if (set.size >= limit) break;
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}
