/**
 * Converte o compêndio de Daggerheart em Markdown (cofre do Obsidian) num pacote
 * "mimir.package" para importar no armário.
 *
 * Uso: node scripts/obsidian-daggerheart.mjs "<pasta Daggerheart>" "<arquivo de saída .json>"
 *
 * O SUMÁRIO (0 - Sumario/Sumario.md) é o mapa do pacote: cada link vira um ou mais
 * assuntos, na ordem do sumário. Links com âncora (#Título) viram um assunto por
 * título; links sem âncora viram um assunto por nota. Notas dentro de Classes/,
 * Ancestralidades/, Comunidades/ e Domínios/ entram mesmo sem link individual.
 * Notas ainda não escritas são só listadas em "avisos" — o projeto pode ser
 * convertido a qualquer momento, à medida que o compêndio cresce.
 *
 * O conteúdo é só lido; nada na pasta de origem é alterado. O pacote gerado
 * contém o texto do seu material e é para uso pessoal — não o versione nem o
 * publique junto com o app.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { parseCalloutSheets, parseStatblock } from './lib/daggerheart-statblock.mjs';
import { CARD_EFFECTS, cardCosts, cardPerRest } from './lib/dh-cartas.mjs';

const ROOT = process.argv[2];
const OUT = process.argv[3];
if (!ROOT || !OUT) {
  console.error('Uso: node scripts/obsidian-daggerheart.mjs "<pasta Daggerheart>" "<saida.json>"');
  process.exit(1);
}
const VERSION = '0.4.0';
const SUMARIO = '0 - Sumario/Sumario.md';

// ---------------------------------------------------------------- utilidades
const has = (rel) => existsSync(join(ROOT, rel));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
const listMd = (relDir) =>
  has(relDir)
    ? readdirSync(join(ROOT, relDir))
        .filter((f) => f.endsWith('.md') && statSync(join(ROOT, relDir, f)).isFile())
        .sort((a, b) => a.localeCompare(b, 'pt-BR'))
        .map((f) => `${relDir}/${f}`)
    : [];
const noAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => noAccents(s).toLowerCase().replace(/[*_`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function slug(s, max = 100) {
  const v = noAccents(s).toLowerCase().replace(/&/g, ' e ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return (v || 'item').slice(0, max).replace(/-+$/g, '');
}
const plain = (s) =>
  s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
function truncate(s, n) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20))}…`;
}

// Imagens da pasta "0 - Sumario/Images", reduzidas (WebP, até 1000 px) pelo navegador do Playwright.
const IMAGE_DATA = {};
const MAX_TEXT = 200_000;
async function convertImages(avisos) {
  const dir = join(ROOT, '0 - Sumario/Images');
  if (!existsSync(dir)) return;
  let chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch {
    avisos.push('Playwright indisponível: imagens não incluídas.');
    return;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const f of readdirSync(dir)) {
    const ext = extname(f).toLowerCase().slice(1);
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) continue;
    const src = `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${readFileSync(join(dir, f)).toString('base64')}`;
    IMAGE_DATA[f] = await page.evaluate(
      async ({ src, maxW, maxLen }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        // Páginas inteiras (fichas) passam do limite de uma seção: baixa a qualidade e,
        // se preciso, a largura até caber, para a imagem ficar no texto e não virar capa.
        let out = '';
        for (const [w, q] of [[maxW, 0.82], [maxW, 0.7], [maxW, 0.6], [900, 0.6], [800, 0.6], [800, 0.5]]) {
          const scale = Math.min(1, w / img.naturalWidth);
          const c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * scale);
          c.height = Math.round(img.naturalHeight * scale);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL('image/webp', q);
          if (out.length <= maxLen) break;
        }
        return out;
      },
      { src, maxW: 1000, maxLen: 190_000 },
    );
  }
  await browser.close();
}

const missingImages = new Set();
const preAvisos = [];
await convertImages(preAvisos);

/** Converte particularidades do Obsidian para Markdown comum. */
function cleanMd(text) {
  let t = text;
  t = t.replace(/^([ \t]*>[ \t]*)\[!\s*([^\]]*)\][+-]?[ \t]*(.*)$/gm, (_, q, inner, rest) => {
    const isType = /^[A-Za-z]+$/.test(inner.trim());
    const title = (isType ? rest : `${inner.trim()}${rest ? ` ${rest}` : ''}`).trim();
    return title ? `${q}**${title}**\n${q.trimEnd()}` : q.trimEnd();
  });
  t = t.replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, name) => {
    const data = IMAGE_DATA[name.trim()];
    if (!data) {
      if (/\.(png|jpe?g|webp|gif)$/i.test(name)) missingImages.add(name.trim());
      return '';
    }
    return `![${basename(name.trim(), extname(name.trim()))}](${data})`;
  });
  t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  t = t.replace(/\[\[([^\]]+)\]\]/g, (_, a) => (a.includes('#') ? a.split('#').pop() : a));
  t = t.replace(/\[([^\]]+)\]\(<[^>]*>\)/g, '$1');
  t = t.replace(/\[([^\]]+)\]\((?!https?:)[^)]*\.md[^)]*\)/g, '$1');
  t = t
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/^\^[A-Za-z0-9-]+[ \t]*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/(\n\s*---\s*)+$/, '')
    .trim();
  return t;
}

/** Divide uma nota em blocos por título (#), respeitando blocos de código. */
function parseHeadings(md) {
  const root = { level: 0, title: '', lines: [], children: [] };
  const stack = [root];
  let fence = false;
  for (const line of md.split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence;
    const m = !fence && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) {
      const node = { level: m[1].length, title: m[2].trim(), lines: [], children: [] };
      while (stack.length > 1 && stack[stack.length - 1].level >= node.level) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else stack[stack.length - 1].lines.push(line);
  }
  return root;
}
const nodeText = (n) => cleanMd(n.lines.join('\n'));
function nodeFullMd(n, depth = 0) {
  const own = n.lines.join('\n');
  const kids = n.children.map((c) => `${'#'.repeat(Math.min(6, depth + 3))} ${c.title}\n${nodeFullMd(c, depth + 1)}`).join('\n\n');
  return [own, kids].filter((x) => x.trim()).join('\n\n');
}
function toSections(node, used, depth = 1) {
  return node.children.map((c) => {
    let id = slug(c.title, 60);
    let k = 2;
    while (used.has(id)) id = `${slug(c.title, 56)}-${k++}`;
    used.add(id);
    const sec = { id, title: c.title.replace(/\*\*/g, '').slice(0, 300) };
    if (depth >= 4) {
      const content = cleanMd(nodeFullMd(c));
      if (content) sec.content = content;
      return sec;
    }
    const content = nodeText(c);
    if (content) sec.content = content;
    const subs = toSections(c, used, depth + 1);
    if (subs.length) sec.sections = subs;
    return sec;
  });
}
function summaryOf(text) {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const p = paras.find((x) => !/^(>|\||\*\s|-\s|!\[|\*\*[^*]+\*\*\s*$)/.test(x)) ?? paras.find((x) => x.startsWith('>'));
  return p ? truncate(plain(p), 300) : undefined;
}
/** Campos estruturados lidos das linhas "- **Rótulo:** valor" (ficha de classe). */
function fieldsFor(type, md) {
  if (type === 'adversario' || type === 'ambiente') {
    const sb = parseStatblock(md);
    return sb && Object.keys(sb.fields).length ? { fields: sb.fields } : undefined;
  }
  if (type !== 'classe') return undefined;
  const get = (label) => md.match(new RegExp(`^-\\s+\\*\\*${label}:\\*\\*\\s*(.+)$`, 'mi'))?.[1].trim();
  const fields = {};
  const dom = get('Domínios');
  if (dom) fields.dominios = dom.split(/\s+e\s+|,\s*/).map((x) => x.trim()).filter(Boolean);
  const ev = Number(get('Evasão inicial'));
  if (ev) fields.evasaoInicial = ev;
  const pv = Number(get('Pontos de Vida iniciais'));
  if (pv) fields.pvIniciais = pv;
  const itens = get('Itens de classe');
  if (itens) fields.itensDeClasse = itens;
  return Object.keys(fields).length ? { fields } : undefined;
}
const findNode = (node, key) => {
  for (const c of node.children) {
    if (norm(c.title) === key) return c;
    const f = findNode(c, key);
    if (f) return f;
  }
  return null;
};

// ---------------------------------------------------------------- estrutura (igual ao adaptador)
const SOURCE = 'lb';
const categories = [
  { id: 'introducao', name: 'Introdução', order: 5, icon: 'book' },
  { id: 'preparando', name: 'Preparando-se para a Aventura', order: 10, icon: 'person' },
  { id: 'criacao', name: 'Criação de Personagem', parent: 'preparando', order: 11 },
  { id: 'dominios', name: 'Domínios', parent: 'preparando', order: 12 },
  { id: 'classes', name: 'Classes', parent: 'preparando', order: 13 },
  { id: 'ancestralidades', name: 'Ancestralidades', parent: 'preparando', order: 14 },
  { id: 'comunidades', name: 'Comunidades', parent: 'preparando', order: 15 },
  { id: 'jogando', name: 'Jogando Aventuras', order: 20, icon: 'dice' },
  { id: 'mecanicas', name: 'Mecânicas Principais', parent: 'jogando', order: 21 },
  { id: 'subindo-nivel', name: 'Subindo de Nível', parent: 'jogando', order: 22 },
  { id: 'armas', name: 'Armas', parent: 'jogando', order: 23 },
  { id: 'armaduras', name: 'Armaduras', parent: 'jogando', order: 24 },
  { id: 'tesouro', name: 'Tesouro', parent: 'jogando', order: 25 },
  { id: 'conduzindo', name: 'Conduzindo Aventuras', order: 30, icon: 'crown' },
  { id: 'mecanicas-mestre', name: 'Mecânicas do Mestre', parent: 'conduzindo', order: 31 },
  { id: 'sessoes-campanhas', name: 'Sessões e Campanhas', parent: 'conduzindo', order: 32 },
  { id: 'adversarios-ambientes', name: 'Adversários e Ambientes', order: 40, icon: 'skull' },
  { id: 'adversarios', name: 'Adversários', parent: 'adversarios-ambientes', order: 41 },
  { id: 'ambientes', name: 'Ambientes', parent: 'adversarios-ambientes', order: 42 },
  { id: 'cenarios', name: 'Cenários de Campanha', order: 50, icon: 'map' },
  { id: 'apendice', name: 'Apêndice', order: 60, icon: 'scroll' },
  { id: 'cartas-dominio', name: 'Cartas de Domínio', parent: 'apendice', order: 61 },
];

/** Pastas cujas notas individuais são assuntos tipados. */
const TYPED_FOLDERS = [
  { re: /^1 — [^/]+\/Classes\/(?!Classes\.md$)[^/]+\.md$/, type: 'classe', category: 'classes' },
  { re: /^1 — [^/]+\/Ancestralidades\/(?!Ancestralidades\.md$)[^/]+\.md$/, type: 'ancestralidade', category: 'ancestralidades' },
  { re: /^1 — [^/]+\/Comunidades\/(?!Comunidades\.md$)[^/]+\.md$/, type: 'comunidade', category: 'comunidades' },
  { re: /^1 — [^/]+\/Domínios\/(?!Domínios\.md$)[^/]+\.md$/, type: 'dominio', category: 'dominios' },
  { re: /^5 — [^/]+\/(?!Cenários de Campanha\.md$)[^/]+\.md$/, type: 'cenario', category: 'cenarios' },
];

/** Categoria e tipo de um link do sumário. */
function classify(file, anchor) {
  for (const t of TYPED_FOLDERS) if (t.re.test(file)) return { type: t.type, category: t.category };
  const a = anchor ? norm(anchor) : '';
  if (file.startsWith('0.5 ')) return { type: 'regra', category: 'introducao' };
  if (file.startsWith('1 — ')) {
    if (/\/Domínios\//.test(file)) return { type: 'regra', category: 'dominios' };
    if (/\/Classes\//.test(file)) return { type: 'regra', category: 'classes' };
    if (/\/Ancestralidades\//.test(file)) return { type: 'regra', category: 'ancestralidades' };
    if (/\/Comunidades\//.test(file)) return { type: 'regra', category: 'comunidades' };
    return { type: 'regra', category: 'criacao' };
  }
  if (file.startsWith('2 — ')) {
    if (/Subindo de nível/.test(file)) return { type: 'regra', category: 'subindo-nivel' };
    if (/\/Equipamento\//.test(file)) return { type: 'regra', category: a.startsWith('armadura') ? 'armaduras' : a.startsWith('arma') ? 'armas' : 'jogando' };
    if (/Tesouro/.test(file)) return { type: 'regra', category: 'tesouro' };
    if (a === 'condicoes') return { type: 'regra', category: 'mecanicas' };
    return { type: 'regra', category: 'mecanicas' };
  }
  if (file.startsWith('3 — ')) return { type: 'regra', category: /Mecânicas do mestre/.test(file) ? 'mecanicas-mestre' : 'sessoes-campanhas' };
  if (file.startsWith('4 — ')) {
    // Nota única ("Adversários e Ambientes.md#Fichas dos Adversários") ou notas separadas.
    if (/Fichas dos adversários/.test(file) || a === 'fichas dos adversarios') return { type: 'regra', category: 'adversarios' };
    if (/Fichas dos ambientes/.test(file) || a === 'fichas dos ambientes') return { type: 'regra', category: 'ambientes' };
    return { type: 'regra', category: 'adversarios-ambientes' };
  }
  if (file.startsWith('5 — ')) return { type: 'regra', category: 'cenarios' };
  if (/Cartas de domínio/.test(file)) return { type: 'regra', category: 'cartas-dominio' };
  return { type: 'regra', category: 'apendice' };
}

// ---------------------------------------------------------------- sumário
if (!has(SUMARIO)) {
  console.error(`Sumário não encontrado em ${join(ROOT, SUMARIO)}`);
  process.exit(1);
}
const vaultPrefix = `${basename(ROOT)}/`;
/** Links na ordem do sumário: { file, anchor, text, chapter, page }. Página: "[texto](<nota>) — p. 12". */
const links = [];
let chapter = '';
for (const line of read(SUMARIO).split('\n')) {
  const h1 = line.match(/^#\s+(.*)$/);
  if (h1) chapter = plain(h1[1].replace(/\[\[([^\]]+)\]\]/g, '$1'));
  for (const m of line.matchAll(/\[([^\]]+)\]\(<([^>]+)>\)(?:\s*—\s*p\.\s*(\d+))?/g)) {
    let target = m[2];
    if (target.startsWith(vaultPrefix)) target = target.slice(vaultPrefix.length);
    const [file, anchor] = target.split('#');
    links.push({ file, anchor: anchor?.trim() || undefined, text: m[1].trim(), chapter: titleChapter(chapter), page: m[3] ? Number(m[3]) : undefined });
  }
}
function titleChapter(s) {
  const m = s.match(/^CAPÍTULO\s+(\d+)\s+—\s+(.*)$/i);
  if (!m) return s.charAt(0) + s.slice(1).toLowerCase();
  const name = m[2].toLowerCase().replace(/(^|\s)(\S)/g, (_, sp, c) => sp + c.toUpperCase()).replace(/\b(De|Da|Do|Para|A|E)\b/g, (w) => w.toLowerCase());
  return `Capítulo ${m[1]} — ${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

// ---------------------------------------------------------------- assuntos
const entries = [];
const usedIds = new Set();
const orderBy = new Map();
const avisos = [...preAvisos];
const seenFiles = new Set();

/**
 * Divide um texto longo em pedaços de até MAX_TEXT, cortando antes de parágrafos que
 * começam com uma linha só em negrito (**TÍTULO**). Corta primeiro nos títulos em
 * maiúsculas e, se um pedaço ainda passar, em qualquer título em negrito ou imagem.
 * Retorna [{ title, text }]; o primeiro pedaço é o texto que fica na própria seção.
 */
function splitBig(text) {
  const blocks = (txt, re) => {
    const out = [];
    for (const para of txt.split(/\n\n/)) {
      // título em negrito ou, no corte fino, uma imagem sozinha no parágrafo (título = nome dela)
      const m = para.match(/^\*\*([^*\n]+)\*\*[ \t]*(?:\n|$)/) ?? (re.fine ? para.match(/^!\[([^\]\n]+)\]\(data:[^)]+\)$/) : null);
      if (out.length === 0 || (m && re.test(m[1]))) out.push({ title: m ? m[1].trim() : '', paras: [para] });
      else out[out.length - 1].paras.push(para);
    }
    return out.map((b) => ({ title: b.title, text: b.paras.join('\n\n') }));
  };
  const group = (bs) => {
    const out = [];
    for (const b of bs) {
      const last = out[out.length - 1];
      if (last && last.text.length + 2 + b.text.length <= MAX_TEXT) last.text += `\n\n${b.text}`;
      else out.push({ ...b });
    }
    return out;
  };
  const caps = (t) => t === t.toUpperCase() && /[A-ZÀ-Ý]/.test(t);
  const out = [];
  for (const big of group(blocks(text, { test: caps }))) {
    if (big.text.length <= MAX_TEXT) out.push(big);
    else {
      const fine = group(blocks(big.text, { test: () => true, fine: true }));
      if (fine[0] && !fine[0].title) fine[0].title = big.title;
      out.push(...fine);
    }
  }
  return out.map((p, k) => ({ title: (p.title || `Continuação ${k + 1}`).slice(0, 300), text: p.text }));
}

function addEntry(e) {
  let id = e.id ?? slug(e.title);
  if (usedIds.has(id)) {
    let k = 2;
    while (usedIds.has(`${id}-${k}`)) k++;
    id = `${id}-${k}`;
  }
  usedIds.add(id);
  // Seção acima do limite de texto (imagens embutidas) é dividida em subseções nos
  // títulos em negrito; se um pedaço ainda passar, a imagem vai para a do assunto
  // ou, se essa já estiver ocupada, para um assunto próprio logo depois deste.
  let image = e.image;
  const spill = [];
  const fitImages = (secs) =>
    secs.map((s) => {
      let content = s.content;
      let extra = [];
      if (content && content.length > MAX_TEXT) {
        const parts = splitBig(content);
        if (parts.length > 1) {
          content = parts[0].text;
          extra = parts.slice(1).map((p, k) => ({ id: `${s.id}-${k + 2}`.slice(0, 120), title: p.title, content: p.text }));
        }
      }
      if (content && content.length > MAX_TEXT) {
        content = content.replace(/!\[([^\]]*)\]\((data:image\/[^)]+)\)/g, (all, alt, data) => {
          if (!image && data.length < 3_000_000) {
            image = data;
            return `_(Imagem “${alt}” no topo do assunto.)_`;
          }
          if (data.length < 3_000_000) {
            spill.push({ alt, data });
            return `_(Imagem “${alt}” no assunto “${alt}”.)_`;
          }
          avisos.push(`imagem "${alt}" grande demais para "${e.title}"`);
          return '';
        });
      }
      const subs = [...fitImages(extra), ...(s.sections ? fitImages(s.sections) : [])];
      return { ...s, ...(content !== undefined ? { content } : {}), ...(subs.length ? { sections: subs } : {}) };
    });
  e.sections = fitImages(e.sections ?? []);
  const order = (orderBy.get(e.category) ?? 0) + 1;
  orderBy.set(e.category, order);
  entries.push({
    id,
    type: e.type,
    title: e.title.replace(/\*\*|__/g, '').trim().slice(0, 300),
    category: e.category,
    ...(e.summary ? { summary: e.summary } : {}),
    ...(image ? { image } : {}),
    sections: e.sections ?? [],
    ...(e.mechanics ? { mechanics: e.mechanics } : {}),
    references: [{ source: SOURCE, ...(e.chapter ? { chapter: e.chapter.slice(0, 200) } : {}), ...(e.page ? { page: e.page } : {}) }],
    order,
  });
  for (const s of spill) {
    addEntry({ type: e.type, category: e.category, chapter: e.chapter, page: e.page, title: s.alt, image: s.data, sections: [{ id: 'descricao', title: 'Descrição', content: `_(Imagem de “${e.title}”.)_` }] });
  }
}

function entryFromNode(node, base) {
  const used = new Set();
  const sections = [];
  const intro = nodeText(node);
  if (intro) {
    used.add('descricao');
    sections.push({ id: 'descricao', title: 'Descrição', content: intro });
  }
  sections.push(...toSections(node, used));
  if (!sections.length) return false; // nota/título ainda sem texto
  const mechanics = fieldsFor(base.type, nodeFullMd(node));
  addEntry({ ...base, title: base.title ?? node.title, summary: summaryOf(intro || nodeFullMd(node)), sections, ...(mechanics ? { mechanics } : {}) });
  return true;
}

/** Fichas (adversário/ambiente): todo título cujo texto começa com "*Patamar N …*" vira um assunto tipado. */
/** Um assunto de adversário/ambiente para cada ficha em callout (veja parseCalloutSheets). */
function entriesFromCallouts(sheets, base) {
  for (const s of sheets) {
    const sections = [];
    const desc = cleanMd(s.description);
    if (desc) sections.push({ id: 'descricao', title: 'Descrição', content: desc });
    const ab = cleanMd(s.abilities);
    if (ab) sections.push({ id: 'caracteristicas', title: s.abilitiesTitle, content: ab });
    for (const p of s.parts) sections.push({ id: slug(p.name, 60), title: p.name, content: cleanMd(p.content) });
    addEntry({
      ...base,
      type: s.kind,
      category: s.kind === 'ambiente' ? 'ambientes' : 'adversarios',
      title: s.name,
      summary: summaryOf(desc.replace(/^\*|\*$/g, '') || s.name),
      sections,
      mechanics: { fields: s.fields },
    });
  }
  return sheets.length;
}

// Fichas em callout só são lidas nas seções de fichas por patamar ("Adversários de 1º Patamar"…);
// os callouts de exemplo no meio das regras ficam como texto.
const SHEET_SECTION = /\bpatamar\b/i;

function statblocks(tree, base) {
  const found = new Set();
  let count = 0;
  const walk = (n) => {
    for (const c of n.children) {
      const sb = parseStatblock(c.lines.join('\n'));
      if (sb) {
        found.add(c);
        count++;
        entryFromNode(c, { ...base, type: sb.kind, category: sb.kind === 'ambiente' ? 'ambientes' : 'adversarios', title: c.title });
        continue;
      }
      if (SHEET_SECTION.test(c.title)) {
        const { sheets, rest } = parseCalloutSheets(c.lines.join('\n'));
        if (sheets.length) {
          count += entriesFromCallouts(sheets, base);
          c.lines = rest;
          if (!rest.join('').trim() && !c.children.length) found.add(c);
        }
      }
      walk(c);
    }
  };
  walk(tree);
  const prune = (n) => ({ ...n, children: n.children.filter((c) => !found.has(c)).map(prune) });
  return { count, rest: prune(tree) };
}

/** Colossos e outras fichas em callout de um cenário: viram adversários; o texto do cenário fica igual. */
function cenarioSheets(rel, base) {
  const { sheets } = parseCalloutSheets(read(rel));
  return entriesFromCallouts(sheets, { ...base, title: undefined });
}

/**
 * Cartas de domínio: um assunto por carta (tipo carta-dominio), a partir dos callouts
 * "> [!note] Nome" / "> *Nível N · Tipo · Custo de troca N*" sob o título do domínio.
 */
function domainCards(rel, base) {
  let domain = '';
  let n = 0;
  const lines = read(rel).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^##\s+(.+?)\s*$/);
    if (h) domain = h[1];
    const m = lines[i].match(/^>\s*\[![^\]]*\][+-]?\s*(.+)$/);
    if (!m || !domain) continue;
    const body = [];
    let j = i + 1;
    while (j < lines.length && lines[j].startsWith('>')) body.push(lines[j++].replace(/^>\s?/, ''));
    i = j - 1;
    const hm = (body[0] ?? '').match(/^\*Nível\s+(\d+)\s*·\s*([^·]+?)\s*·\s*Custo de troca\s+(\d+)\*$/);
    if (!hm) continue;
    const text = cleanMd(body.slice(1).join('\n')).trim();
    addEntry({
      ...base,
      type: 'carta-dominio',
      category: 'cartas-dominio',
      title: m[1].trim(),
      summary: summaryOf(text),
      sections: [{ id: 'descricao', title: 'Descrição', content: `*Nível ${hm[1]} · ${hm[2]} · Custo de troca ${hm[3]}*\n\n${text}` }],
      mechanics: cardMechanics(slug(m[1].trim()), text, { dominio: domain, nivel: Number(hm[1]), tipoCarta: hm[2], custoRecordar: Number(hm[3]) }),
    });
    n++;
  }
  return n;
}

/** Campos e modificadores de uma carta: custos e "uma vez por descanso" lidos do texto; o resto de `dh-cartas.mjs`. */
function cardMechanics(id, text, fields) {
  const { modifiers, ...extra } = CARD_EFFECTS[id] ?? {};
  const custos = cardCosts(text);
  const porDescanso = cardPerRest(text);
  return {
    fields: { ...fields, ...(custos.length ? { custos } : {}), ...(porDescanso ? { porDescanso } : {}), ...extra },
    ...(modifiers?.length ? { modifiers } : {}),
  };
}

/** Nota inteira: um assunto por título de nível 1 (ou um só, se não houver). */
function wholeNote(rel, base, tree = parseHeadings(read(rel))) {
  if (base.category === 'adversarios' || base.category === 'ambientes' || base.category === 'adversarios-ambientes') {
    const { count, rest } = statblocks(tree, base);
    if (count) {
      const hasRest = rest.lines.join('').trim() || rest.children.some((c) => nodeFullMd(c).trim());
      return count + (hasRest ? wholeNoteRaw(rel, base, rest) : 0);
    }
  }
  return wholeNoteRaw(rel, base, tree);
}
function wholeNoteRaw(rel, base, tree) {
  const h1 = tree.children.filter((c) => c.level === 1);
  if (!h1.length) return entryFromNode({ ...tree, title: base.title ?? basename(rel, '.md') }, base) ? 1 : 0;
  if (tree.lines.join('').trim()) h1[0].lines.unshift(...tree.lines);
  let n = 0;
  for (const node of h1) if (entryFromNode(node, { ...base, title: h1.length === 1 ? (base.title ?? node.title) : node.title })) n++;
  return n;
}

// Agrupa os links por nota, preservando a ordem da primeira aparição.
const byFile = new Map();
for (const l of links) {
  if (!byFile.has(l.file)) byFile.set(l.file, { file: l.file, chapter: l.chapter, text: l.text, anchors: [], whole: false });
  const g = byFile.get(l.file);
  if (l.anchor) g.anchors.push(l);
  else {
    g.whole = true;
    g.page ??= l.page;
  }
}

const process1 = (g) => {
  if (seenFiles.has(g.file)) return;
  seenFiles.add(g.file);
  if (!has(g.file)) {
    avisos.push(`nota ainda não existe: ${g.file}`);
    return;
  }
  if (/(^|\/)Cartas de domínio\.md$/i.test(g.file) && !g.anchors.length) {
    if (!domainCards(g.file, { chapter: g.chapter, page: g.page })) avisos.push(`nenhuma carta lida em ${g.file}`);
    return;
  }
  if (g.anchors.length) {
    const tree = parseHeadings(read(g.file));
    const found = g.anchors.map((a) => findNode(tree, norm(a.anchor)));
    if (g.whole) {
      // Link para a nota inteira + links para títulos dela: a nota inteira fica com
      // o que sobra (abertura e títulos sem link próprio), sem repetir os títulos linkados.
      const linked = new Set(found.filter(Boolean));
      const prune = (n) => ({ ...n, children: n.children.filter((c) => !linked.has(c)).map(prune) });
      const { type, category } = classify(g.file);
      wholeNote(g.file, { type, category, chapter: g.chapter, page: g.page }, prune(tree));
    }
    for (const [i, a] of g.anchors.entries()) {
      const linkedOthers = new Set(found.filter((n, j) => n && j !== i));
      const pruneLinked = (n) => ({ ...n, children: n.children.filter((c) => !linkedOthers.has(c)).map(pruneLinked) });
      const node = found[i] && pruneLinked(found[i]);
      if (!node) {
        avisos.push(`título "${a.anchor}" não encontrado em ${g.file}`);
        continue;
      }
      const { type, category } = classify(g.file, a.anchor);
      if (!entryFromNode(node, { type, category, chapter: g.chapter, page: a.page, title: node.title })) avisos.push(`título "${a.anchor}" ainda sem texto em ${g.file}`);
    }
    return;
  }
  const { type, category } = classify(g.file);
  if (!wholeNote(g.file, { type, category, chapter: g.chapter, page: g.page, title: TYPED_FOLDERS.some((t) => t.re.test(g.file)) ? basename(g.file, '.md') : undefined })) avisos.push(`nota ainda sem texto: ${g.file}`);
  if (type === 'cenario') cenarioSheets(g.file, { chapter: g.chapter, page: g.page });
};

for (const g of byFile.values()) {
  process1(g);
  // Pasta tipada: notas irmãs sem link próprio entram logo depois do índice.
  const dir = dirname(g.file);
  for (const rel of listMd(dir)) {
    if (seenFiles.has(rel) || !TYPED_FOLDERS.some((t) => t.re.test(rel))) continue;
    process1(byFile.get(rel) ?? { file: rel, chapter: g.chapter, anchors: [], whole: true });
  }
}

// ---------------------------------------------------------------- regras da ficha
// Cada número abaixo está escrito no livro (Criação de Personagem, Pontos de Vida,
// Pontos de Fadiga, Esperança, Limiares de Dano e Subindo de Nível).
const rules = {
  formulas: {
    // Proficiência 1 no nível 1; +1 permanente nos níveis 2, 5 e 8.
    proficiencia: 'if(nivel >= 8, 4, if(nivel >= 5, 3, if(nivel >= 2, 2, 1)))',
    // Evasão inicial da classe, modificada pelo equipamento.
    evasao: 'classe.evasao + equipamento.evasao',
    // Limiares: limiares base da armadura + nível do personagem.
    limiarMaior: 'equipamento.limiarMaior + nivel',
    limiarGrave: 'equipamento.limiarGrave + nivel',
    pvMax: 'classe.pv',
    pvLimite: '12',
    // Todas as classes começam com 6 PF; máximo de 12.
    fadigaMax: '6',
    fadigaLimite: '12',
    // Esperança: começa com 2, máximo de 6.
    esperancaMax: '6',
    esperancaInicial: '2',
    // Pontos de Armadura disponíveis = Armadura (armadura base e bônus dos itens).
    armaduraMax: 'equipamento.armadura',
    // Duas Experiências iniciais com +2.
    experienciasIniciais: '2',
    experienciaValor: '2',
    // Patamares de Jogo: 1º = nível 1; 2º = 2 a 4; 3º = 5 a 7; 4º = 8 a 10. A conquista vem no
    // primeiro nível de cada patamar (2, 5 e 8).
    patamar: 'if(nivel >= 8, 4, if(nivel >= 5, 3, if(nivel >= 2, 2, 1)))',
    nivelMaximo: '10',
    // Opções de avanço: duas a cada nível.
    avancosPorNivel: '2',
  },
  tables: [
    { id: 'distribuicao-atributos', title: 'Distribuição de modificadores de atributo', columns: ['Modificador'], rows: ['+2', '+1', '+1', '0', '0', '-1'].map((v) => ({ cells: [v] })) },
    // Opções de Avanço do guia de classe (Subindo de Nível): espaços de marcação por patamar e
    // quantas das escolhas do nível a opção gasta (as caixas em negrito marcam as duas).
    {
      id: 'avancos',
      title: 'Opções de avanço',
      columns: ['Opção', 'Texto', '2º patamar', '3º patamar', '4º patamar', 'Escolhas gastas'],
      rows: [
        ['atributos', 'Escolha dois atributos desmarcados, os marque e receba um bônus de +1 em cada.', '3', '3', '3', '1'],
        ['pv', 'Aumente seus PV em 1 permanentemente.', '2', '2', '2', '1'],
        ['pf', 'Aumente seus PF em 1 permanentemente.', '2', '2', '2', '1'],
        ['experiencias', 'Receba +1 em duas Experiências permanentemente.', '1', '1', '1', '1'],
        ['carta', 'Escolha uma nova carta de domínio de um domínio ao qual você tem acesso e de um nível igual ou menor que o seu.', '1', '1', '1', '1'],
        ['evasao', 'Aumente sua Evasão em +1 permanentemente.', '1', '1', '1', '1'],
        ['subclasse', 'Pegue sua carta de subclasse aprimorada. Em seguida, corte a opção de multiclasse deste patamar.', '0', '1', '1', '1'],
        ['proficiencia', 'Aumente sua Proficiência em +1.', '0', '1', '1', '2'],
        ['multiclasse', 'Multiclasse: escolha uma classe adicional para o seu personagem. Em seguida, corte “Pegue uma carta de subclasse aprimorada” e a outra opção de multiclasse nesta ficha.', '0', '1', '1', '2'],
      ].map((cells) => ({ cells })),
    },
  ],
  resources: [
    { id: 'pv', name: 'Pontos de Vida', max: 'pvMax' },
    { id: 'fadiga', name: 'Pontos de Fadiga', max: 'fadigaMax' },
    { id: 'esperanca', name: 'Esperança', max: 'esperancaMax' },
    { id: 'armadura', name: 'Pontos de Armadura', max: 'armaduraMax' },
  ],
};

// ---------------------------------------------------------------- pacote
const now = new Date().toISOString();
const pkg = {
  format: 'mimir.package',
  formatVersion: 1,
  id: 'daggerheart-basico',
  name: 'Daggerheart — Livro Básico',
  system: 'daggerheart',
  version: VERSION,
  origin: 'official',
  description: 'Livro Básico de Daggerheart (v1.1), convertido do compêndio pessoal em Markdown seguindo o sumário. Uso pessoal.',
  sources: [{ id: SOURCE, title: 'Daggerheart — Livro Básico v1.1', abbreviation: 'LB', publisher: 'Darrington Press' }],
  categories,
  entries,
  rules,
  createdAt: now,
  updatedAt: now,
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(pkg));
const porTipo = {};
for (const e of entries) porTipo[e.type] = (porTipo[e.type] ?? 0) + 1;
console.log(
  JSON.stringify(
    { arquivo: OUT, versao: VERSION, imagens: Object.keys(IMAGE_DATA).length, imagensAusentes: [...missingImages], links: links.length, notasNoSumario: byFile.size, assuntos: entries.length, porTipo, pendentes: avisos.length, avisos: avisos.slice(0, 200) },
    null,
    1,
  ),
);
