/**
 * Armas e armaduras de Daggerheart. O pacote transcreve as listas do livro como
 * tabelas Markdown, uma seção por patamar; aqui elas viram itens de inventário.
 * Só o que está nas tabelas é lido — nenhum valor é inventado.
 */
import type { SystemRules } from '@/core/characters/systemRules';
import type { InventoryItem } from '@/core/characters/types';
import type { Section } from '@/core/packages/schema';
import { createId, normalizeSearch } from '@/shared/utilities/ids';

export interface DhEquipment {
  /** Uid da entrada do pacote que traz a tabela. */
  uid: string;
  kind: 'arma' | 'armadura';
  /** "principal" ou "secundária" para armas. */
  group?: string;
  tier: number;
  name: string;
  fields: Record<string, string | number>;
}

/** Lê as linhas de uma tabela Markdown: cabeçalho + linhas (ignora a linha de separação). */
export function parseMarkdownTable(md: string): { header: string[]; rows: string[][] } | null {
  const lines = md.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('|'));
  if (lines.length < 2) return null;
  const cells = (l: string) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const header = cells(lines[0]!);
  const rows = lines.slice(1).filter((l) => !/^\|[\s:|-]+\|$/.test(l)).map(cells);
  return { header, rows };
}

const tierOf = (title: string): number | null => {
  const m = title.match(/(\d)\s*[ºo°]?\s*Patamar/i);
  return m ? Number(m[1]) : null;
};

/** Tabelas Markdown de um texto, separadas por linhas que não são de tabela. */
export function parseMarkdownTables(md: string): { header: string[]; rows: string[][] }[] {
  const out: { header: string[]; rows: string[][] }[] = [];
  let block: string[] = [];
  const flush = () => {
    const t = block.length ? parseMarkdownTable(block.join('\n')) : null;
    if (t) out.push(t);
    block = [];
  };
  for (const l of md.split('\n')) {
    if (l.trim().startsWith('|')) block.push(l);
    else flush();
  }
  flush();
  return out;
}

/** Seções em ordem, cada uma com o patamar do próprio título ou, sem ele, do título de cima. */
const flat = (sections: Section[], tier: number | null = null): { sec: Section; tier: number | null }[] =>
  sections.flatMap((s) => {
    const t = tierOf(s.title) ?? tier;
    return [{ sec: s, tier: t }, ...flat(s.sections ?? [], t)];
  });

/** Coluna pelo nome (sem acento, minúsculas). */
const col = (header: string[], row: string[], name: string): string => {
  const i = header.findIndex((h) => normalizeSearch(h).startsWith(name));
  const v = i >= 0 ? (row[i] ?? '').trim() : '';
  return v === '—' || v === '-' ? '' : v;
};

export function dhEquipment(rules: SystemRules): DhEquipment[] {
  const out: DhEquipment[] = [];
  for (const rc of rules.contents) {
    const id = normalizeSearch(rc.entryId);
    const isWeapon = id.startsWith('armas-');
    const isArmor = id === 'armaduras';
    if (!isWeapon && !isArmor) continue;
    const group = isWeapon ? (id.includes('secundaria') ? 'secundária' : 'principal') : undefined;
    for (const { sec, tier } of flat(rc.data.sections ?? [])) {
      if (!tier || !sec.content) continue;
      for (const t of parseMarkdownTables(sec.content)) for (const row of t.rows) {
        const name = col(t.header, row, 'nome');
        if (!name) continue;
        if (isWeapon) {
          out.push({
            uid: rc.uid,
            kind: 'arma',
            group,
            tier,
            name,
            fields: {
              patamar: String(tier),
              categoriaArma: group!,
              atributo: col(t.header, row, 'atributo'),
              alcance: col(t.header, row, 'alcance'),
              dano: col(t.header, row, 'dano'),
              empunhadura: col(t.header, row, 'empunhadura'),
              caracteristica: col(t.header, row, 'habilidade'),
            },
          });
        } else {
          const base = Number(col(t.header, row, 'armadura base'));
          out.push({
            uid: rc.uid,
            kind: 'armadura',
            tier,
            name,
            fields: {
              patamar: String(tier),
              limiares: col(t.header, row, 'limiares'),
              pontuacaoArmadura: Number.isFinite(base) ? base : 0,
              caracteristica: col(t.header, row, 'habilidade'),
            },
          });
        }
      }
    }
  }
  return out;
}

export function itemFromEquipment(e: DhEquipment): InventoryItem {
  return { id: createId(), uid: e.uid, name: e.name, kind: e.kind, qty: 1, slots: 0, equipped: true, fields: { ...e.fields } };
}

/** "5 / 11" → [5, 11]. */
export function parseThresholds(text: unknown): [number, number] | null {
  const m = String(text ?? '').match(/(\d+)\s*\/\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Efeitos numéricos escritos na habilidade: "+1 em Evasão", "–1 na Evasão", "+2 Pontos de Armadura". */
export function abilityBonus(text: unknown, target: 'evasao' | 'armadura'): number {
  const t = String(text ?? '').replace(/[–−]/g, '-');
  const re = target === 'evasao' ? /([+-]\s*\d+)\s+(?:em|na|no)\s+(?:sua\s+)?Ev[a]?s[aã]o/gi : /([+-]\s*\d+)\s+(?:Pontos?\s+de\s+Armadura|PA)\b/gi;
  let sum = 0;
  for (const m of t.matchAll(re)) sum += Number(m[1]!.replace(/\s/g, ''));
  return sum;
}
