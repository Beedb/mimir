/**
 * Lê as linhas de estatística de uma ficha de adversário ou ambiente de
 * Daggerheart no formato combinado no "Modelo de formatação":
 *
 *   *Patamar 1 Padrão*
 *   **Motivações e táticas:** …
 *   **Dificuldade:** 12 | **Limiares:** 8/15 | **PV:** 5 | **Fadiga:** 3
 *   **Ataque:** +2 | **Garras:** Corpo a corpo | 1d8+2 fís
 *   **Experiência:** Rastrear +2
 *
 * Ambientes usam **Impulsos:**, **Dificuldade:** e **Adversários potenciais:**.
 * Só extrai o que está escrito; nada é calculado ou inventado.
 */

const noAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const key = (s) => noAccents(s).toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

const LABELS = {
  dificuldade: 'dificuldade',
  limiares: 'limiares',
  'limiares de dano': 'limiares',
  pv: 'pv',
  'pontos de vida': 'pv',
  fadiga: 'fadiga',
  'pontos de fadiga': 'fadiga',
  ataque: 'ataque',
  experiencia: 'experiencias',
  experiencias: 'experiencias',
  'motivacoes e taticas': 'motivacoes',
  impulsos: 'impulsos',
  'adversarios potenciais': 'adversariosPotenciais',
};
const NUMERIC = new Set(['dificuldade', 'pv', 'fadiga']);

/** @returns {{ kind: 'adversario' | 'ambiente', fields: Record<string, string | number> } | null} */
export function parseStatblock(md) {
  const lines = md.split('\n').map((l) => l.trim());
  const tierLine = lines.find((l) => /^[*_]Patamar\s+\d/i.test(l));
  if (!tierLine) return null;
  const fields = {};
  const tm = tierLine.replace(/^[*_]+|[*_]+$/g, '').match(/^Patamar\s+(\d+)\s*(.*)$/i);
  if (tm) {
    fields.patamar = tm[1];
    if (tm[2].trim()) fields.tipo = tm[2].trim();
  }
  for (const line of lines) {
    if (!line.startsWith('**')) continue;
    const parts = line.split(/\s+\|\s+/);
    for (let i = 0; i < parts.length; i++) {
      const m = parts[i].match(/^\*\*([^*:]+):\*\*\s*(.*)$/);
      if (!m) continue;
      const k = LABELS[key(m[1])];
      if (!k) continue;
      if (k === 'ataque') {
        fields.ataque = m[2].trim();
        // O restante da linha é o ataque padrão: "**Garras:** Corpo a corpo | 1d8+2 fís".
        const rest = parts.slice(i + 1).join(' | ').replace(/\*\*([^*]+):\*\*/, '$1:').trim();
        if (rest) fields.ataquePadrao = rest;
        break;
      }
      const v = m[2].trim();
      if (NUMERIC.has(k)) {
        const n = Number(v.match(/-?\d+/)?.[0]);
        if (Number.isFinite(n)) fields[k] = n;
      } else if (v) fields[k] = v;
    }
  }
  const kind = 'impulsos' in fields || 'adversariosPotenciais' in fields ? 'ambiente' : 'adversario';
  if (fields.tipo) {
    fields[kind === 'ambiente' ? 'tipoAmbiente' : 'tipoAdversario'] = fields.tipo;
    delete fields.tipo;
  }
  return { kind, fields };
}

/*
 * Fichas em callout do Obsidian (formato usado no cofre):
 *
 *   > [!note] Nome
 *   > *Tipo (1º patamar)*            ← linha que marca a ficha; hordas: "*Horda (1º patamar) (2/PV)*"
 *   > *Descrição.*
 *   > **Motivações e táticas:** …    (ambientes: **Impulsos:**, **Dificuldade:**, **Adversários:**)
 *   > **Dificuldade:** 12 | **Limiares:** 4/8 | 3 PV | 3 PF
 *   > **ATQ:** −4 | **Porrete:** corpo a corpo | 1d4+1 fís
 *   > **Experiência:** …
 *   >
 *   > **Habilidades**
 *   > **Nome (passiva):** texto
 *
 * Colossos: a ficha do colosso é seguida das fichas dos segmentos (callouts sem a linha de
 * patamar, "Nome (Cabeça)"), que viram partes da ficha do colosso.
 * Só extrai o que está escrito; nada é calculado ou inventado.
 */
const AMBIENTE_TIPOS = new Set(['evento', 'exploracao', 'social', 'travessia']);
const TIER_RE = /^\*([^*()]+?)\s*\((\d+)\s*[º°]\s*patamar\)\s*(\([^)]*\))?\s*\*$/i;
const CALLOUT_LABELS = {
  ...LABELS,
  limiar: 'limiares',
  atq: 'ataque',
  pf: 'fadiga',
  adversarios: 'adversariosPotenciais',
};

/** Blocos de callout `> [!tipo] Título` de um texto, com as linhas (sem o `>`) e a posição. */
function callouts(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^>\s*\[![^\]]*\][+-]?\s*(.*)$/);
    if (!m) continue;
    let j = i + 1;
    const body = [];
    while (j < lines.length && /^>/.test(lines[j])) body.push(lines[j++].replace(/^>\s?/, ''));
    out.push({ title: m[1].trim(), body, start: i, end: j });
    i = j - 1;
  }
  return out;
}

/** Lê uma linha "**A:** x | **B:** y | 3 PV | 3 PF" para os campos. */
function readStatLine(line, fields) {
  const parts = line.split(/\s+\|\s+/);
  let known = false;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    const m = p.match(/^\*\*([^*:]+):\*\*\s*(.*)$/);
    if (!m) {
      const u = p.match(/^(?:(\d+)\s*(PV|PF)|(PV|PF)\s*(\d+))$/i);
      if (!u) continue;
      const n = Number(u[1] ?? u[4]);
      const which = (u[2] ?? u[3]).toUpperCase();
      // "N PV" repetido no lugar de PF (erro do livro) conta como fadiga.
      if (which === 'PV' && !('pv' in fields)) fields.pv = n;
      else fields.fadiga = n;
      known = true;
      continue;
    }
    const k = CALLOUT_LABELS[key(m[1])];
    if (!k) continue;
    const v = m[2].trim();
    if (k === 'ataque') {
      fields.ataque = v;
      const rest = parts.slice(i + 1).join(' | ').replace(/\*\*([^*]+):\*\*/, '$1:').trim();
      if (rest) fields.ataquePadrao = rest;
      return true;
    }
    if (NUMERIC.has(k)) {
      const n = Number(v.match(/^-?\d+/)?.[0]);
      if (!Number.isFinite(n)) return false; // ex.: "especial (veja …)": a linha fica no texto
      fields[k] = n;
      known = true;
    } else if (v) {
      fields[k] = v;
      known = true;
    }
  }
  return known;
}

/** Ficha (ou segmento) a partir das linhas do callout. */
function readSheet(body) {
  const fields = {};
  const desc = [];
  const rest = [];
  let tier = null;
  let inAbilities = false;
  let abilitiesTitle = 'Habilidades';
  for (const raw of body) {
    const line = raw.trim();
    if (inAbilities) {
      rest.push(raw);
      continue;
    }
    if (!line) continue;
    const h = line.match(/^\*\*(Habilidades|Características)\*\*$/i);
    if (h) {
      inAbilities = true;
      abilitiesTitle = h[1];
      continue;
    }
    const t = !tier && line.match(TIER_RE);
    if (t) {
      tier = { tipo: t[1].trim(), patamar: t[2], extra: t[3] ?? '' };
      continue;
    }
    if (line.startsWith('**') && readStatLine(line, fields)) continue;
    desc.push(line);
  }
  return { tier, fields, desc, abilities: rest.join('\n').trim(), abilitiesTitle };
}

/**
 * Fichas em callout de um texto.
 * @returns {{ sheets: Array<{ name: string, kind: 'adversario' | 'ambiente', fields: Record<string, string | number>,
 *   description: string, abilities: string, abilitiesTitle: string, parts: Array<{ name: string, content: string }> }>, rest: string[] }}
 *   `rest` são as linhas do texto sem os callouts que viraram fichas.
 */
export function parseCalloutSheets(md) {
  const lines = md.split('\n');
  const sheets = [];
  const drop = new Set();
  let colossus = null;
  for (const c of callouts(lines)) {
    const s = readSheet(c.body);
    if (s.tier) {
      const kind = AMBIENTE_TIPOS.has(noAccents(s.tier.tipo).toLowerCase()) || 'impulsos' in s.fields ? 'ambiente' : 'adversario';
      const fields = { patamar: s.tier.patamar };
      const tipo = `${s.tier.tipo}${s.tier.extra ? ` ${s.tier.extra}` : ''}`;
      fields[kind === 'ambiente' ? 'tipoAmbiente' : 'tipoAdversario'] = tipo;
      Object.assign(fields, s.fields);
      const sheet = { name: c.title, kind, fields, description: s.desc.join('\n\n'), abilities: s.abilities, abilitiesTitle: s.abilitiesTitle, parts: [] };
      sheets.push(sheet);
      colossus = /^colosso$/i.test(s.tier.tipo) ? { sheet, key: c.title.split(/[\s,]/)[0].toLowerCase() } : null;
      for (let i = c.start; i < c.end; i++) drop.add(i);
      continue;
    }
    // Segmento do último colosso: "Nome (Parte)".
    if (colossus && c.title.toLowerCase().startsWith(`${colossus.key} (`)) {
      const content = c.body.join('\n').replace(/^\s*\*\*Habilidades\*\*\s*$/im, '**Habilidades**').trim();
      colossus.sheet.parts.push({ name: c.title, content });
      for (let i = c.start; i < c.end; i++) drop.add(i);
      continue;
    }
    colossus = null;
  }
  return { sheets, rest: lines.filter((_, i) => !drop.has(i)) };
}
