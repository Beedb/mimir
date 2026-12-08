/**
 * Converte o compêndio de Tormenta20 em Markdown (cofre do Obsidian) num pacote
 * "mimir.package" para importar no armário.
 *
 * Uso: node scripts/obsidian-t20.mjs "<pasta T20>" "<arquivo de saída .json>"
 *
 * O conteúdo é só lido; nada na pasta de origem é alterado. O pacote gerado
 * contém o texto do seu material e é para uso pessoal — não o versione nem o
 * publique junto com o app.
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import { ARMAS, ATAQUES, AUMENTO_ATRIBUTO, CAMPOS, EFEITOS, ESCOLHAS_PODER, ESCOLHAS_RACA, SITUACOES, TAMANHOS, USOS, USOS_PODER } from './lib/t20-efeitos.mjs';

const ROOT = process.argv[2];
const OUT = process.argv[3];
if (!ROOT || !OUT) {
  console.error('Uso: node scripts/obsidian-t20.mjs "<pasta T20>" "<saida.json>"');
  process.exit(1);
}

// ---------------------------------------------------------------- utilidades
// Links internos do cofre ("[texto](<nota.md#seção>)") viram texto e marcadores de bloco ("^id" sozinho na linha)
// somem já na leitura, porque alguns campos (ex.: obrigações dos deuses) não passam por cleanMd.
const readRaw = (rel) =>
  readFileSync(join(ROOT, rel), 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\[([^\]]+)\]\(<[^>]*>\)/g, '$1')
    .replace(/\n\n\^[A-Za-z0-9-]+[ \t]*(?=\n|$)/g, '');
/**
 * Notas que podem estar juntas em um arquivo só: o capítulo 4 pode ser uma nota única ("Magias.md") com um título de
 * nível 1 para cada parte. Cada parte é lida como se fosse a nota separada de antes.
 */
const VIRTUAL = new Map();
const read = (rel) => VIRTUAL.get(rel) ?? readRaw(rel);
const listMd = (relDir) =>
  readdirSync(join(ROOT, relDir))
    .filter((f) => f.endsWith('.md') && statSync(join(ROOT, relDir, f)).isFile())
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((f) => `${relDir}/${f}`);
const noAccents = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const norm = (s) => noAccents(s).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function slug(s, max = 100) {
  const v = noAccents(s).toLowerCase().replace(/<[^>]*>/g, '').replace(/&/g, ' e ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return (v || 'item').slice(0, max).replace(/-+$/g, '');
}
const SMALL = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos', 'com', 'para', 'por', 'ao', 'aos', 'à', 'às', 'sem', 'sob', 'um', 'uma']);
function titleCase(s) {
  return s
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('');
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
const IMAGE_DATA = {};

/** Converte particularidades do Obsidian para Markdown comum. */
function cleanMd(text) {
  let t = text;
  // Callouts: "> [!NOTE] Título" → "> **Título**"
  t = t.replace(/^([ \t]*>[ \t]*)\[!\s*([^\]]*)\][+-]?[ \t]*(.*)$/gm, (_, q, inner, rest) => {
    const isType = /^[A-Za-z]+$/.test(inner.trim());
    const title = (isType ? rest : `${inner.trim()}${rest ? ` ${rest}` : ''}`).trim();
    return title ? `${q}**${title}**
${q.trimEnd()}` : q.trimEnd();
  });
  // Imagens embutidas
  t = t.replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, name) => {
    const data = IMAGE_DATA[name.trim()];
    return data ? `![${basename(name, extname(name))}](${data})` : '';
  });
  // Wikilinks
  t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  t = t.replace(/\[\[([^\]]+)\]\]/g, (_, a) => (a.includes('#') ? a.split('#').pop() : a));
  // Links internos do cofre viram texto
  t = t.replace(/\[([^\]]+)\]\(<[^>]*>\)/g, '$1');
  t = t.replace(/\[([^\]]+)\]\((?!https?:)[^)]*\.md[^)]*\)/g, '$1');
  // Espaços
  t = t
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Marcadores de bloco do Obsidian ("^id" sozinho na linha)
  t = t.replace(/^\^[A-Za-z0-9-]+[ \t]*$/gm, '').replace(/\n{3,}/g, '\n\n');
  t = t.replace(/(\n\s*---\s*)+$/, '').trim();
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

/** Converte os filhos de um nó em seções (até 4 níveis). */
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

// ---------------------------------------------------------------- pacote
const SOURCE = 'jda';
const categories = [
  { id: 'personagem', name: 'Construção de Personagem', order: 10, icon: 'person' },
  { id: 'criacao', name: 'Criação de Personagem', parent: 'personagem', order: 10 },
  { id: 'racas', name: 'Raças', parent: 'personagem', order: 11 },
  { id: 'classes', name: 'Classes', parent: 'personagem', order: 12 },
  { id: 'origens', name: 'Origens', parent: 'personagem', order: 13 },
  { id: 'divindades', name: 'Divindades', parent: 'personagem', order: 14 },
  { id: 'pericias-poderes', name: 'Perícias e Poderes', order: 20, icon: 'spark' },
  { id: 'pericias', name: 'Perícias', parent: 'pericias-poderes', order: 21 },
  { id: 'poderes', name: 'Poderes Gerais', parent: 'pericias-poderes', order: 22 },
  { id: 'poderes-combate', name: 'Poderes de Combate', parent: 'pericias-poderes', order: 23 },
  { id: 'poderes-destino', name: 'Poderes de Destino', parent: 'pericias-poderes', order: 24 },
  { id: 'poderes-magia', name: 'Poderes de Magia', parent: 'pericias-poderes', order: 25 },
  { id: 'poderes-concedidos', name: 'Poderes Concedidos', parent: 'pericias-poderes', order: 26 },
  { id: 'poderes-tormenta', name: 'Poderes da Tormenta', parent: 'pericias-poderes', order: 27 },
  { id: 'poderes-classe', name: 'Poderes de Classe', parent: 'pericias-poderes', order: 28 },
  { id: 'poderes-origem', name: 'Poderes de Origem', parent: 'pericias-poderes', order: 29 },
  { id: 'equipamento', name: 'Equipamento', order: 30, icon: 'sword' },
  { id: 'regras-equipamento', name: 'Regras de Equipamento', parent: 'equipamento', order: 30 },
  { id: 'armas', name: 'Armas', parent: 'equipamento', order: 31 },
  { id: 'armaduras-escudos', name: 'Armaduras e Escudos', parent: 'equipamento', order: 32 },
  { id: 'itens-gerais', name: 'Itens Gerais', parent: 'equipamento', order: 33 },
  { id: 'itens-superiores', name: 'Itens Superiores', parent: 'equipamento', order: 34 },
  { id: 'magia', name: 'Magia', order: 40, icon: 'star' },
  { id: 'regras-magia', name: 'Regras de Magia', parent: 'magia', order: 40 },
  { id: 'magias-arcanas', name: 'Magias Arcanas', parent: 'magia', order: 41 },
  { id: 'magias-divinas', name: 'Magias Divinas', parent: 'magia', order: 42 },
  { id: 'magias-universais', name: 'Magias Universais', parent: 'magia', order: 43 },
  { id: 'jogo', name: 'Regras de Jogo', order: 50, icon: 'book' },
  { id: 'introducao', name: 'Introdução', parent: 'jogo', order: 50 },
  { id: 'regras-gerais', name: 'Regras Gerais', parent: 'jogo', order: 51 },
  { id: 'combate', name: 'Combate', parent: 'jogo', order: 52 },
  { id: 'condicoes', name: 'Condições', parent: 'jogo', order: 53 },
  { id: 'mestre', name: 'O Mestre', order: 60, icon: 'crown' },
  { id: 'mestrando', name: 'Mestrando', parent: 'mestre', order: 60 },
  { id: 'ameacas', name: 'Ameaças', parent: 'mestre', order: 61 },
  { id: 'criaturas', name: 'Criaturas', parent: 'mestre', order: 61 },
  { id: 'recompensas', name: 'Recompensas', parent: 'mestre', order: 62 },
  { id: 'itens-magicos', name: 'Itens Mágicos', parent: 'mestre', order: 63 },
  { id: 'mundo', name: 'Mundo', order: 70, icon: 'map' },
  { id: 'historia', name: 'História de Arton', parent: 'mundo', order: 71 },
  { id: 'reinado', name: 'O Reinado', parent: 'mundo', order: 72 },
  { id: 'alem-do-reinado', name: 'Além do Reinado', parent: 'mundo', order: 73 },
];

const entries = [];
const usedIds = new Set();
const orderBy = new Map();
const report = { avisos: [] };

function addEntry(e) {
  let id = e.id ?? slug(e.title);
  if (usedIds.has(id)) {
    let k = 2;
    while (usedIds.has(`${id}-${k}`)) k++;
    id = `${id}-${k}`;
  }
  usedIds.add(id);
  const order = (orderBy.get(e.category) ?? 0) + 1;
  orderBy.set(e.category, order);
  const entry = {
    id,
    type: e.type,
    title: e.title.replace(/\*\*|__/g, '').replace(/^\*(.*)\*$/, '$1').trim().slice(0, 300),
    category: e.category,
    ...(e.summary ? { summary: e.summary } : {}),
    ...(e.image ? { image: e.image } : {}),
    ...(e.tags?.length ? { tags: e.tags } : {}),
    sections: e.sections ?? [],
    references: [{ source: SOURCE, ...(e.chapter ? { chapter: e.chapter } : {}) }],
    ...(e.mechanics ? { mechanics: e.mechanics } : {}),
    order: e.order ?? order,
  };
  entries.push(entry);
  return entry;
}

/** Monta um assunto a partir de um bloco de título (# ou ##). */
function entryFromNode(node, base) {
  const used = new Set();
  const sections = [];
  const intro = nodeText(node);
  if (intro) {
    used.add('descricao');
    sections.push({ id: 'descricao', title: base.introTitle ?? 'Descrição', content: intro });
  }
  sections.push(...toSections(node, used));
  return addEntry({ ...base, title: base.title ?? node.title, summary: base.summary ?? summaryOf(intro || nodeFullMd(node)), sections });
}

/** Assunto do tipo "regra" para cada título de nível 1 da nota. */
function ruleNote(rel, category, chapter, extra = {}) {
  const tree = parseHeadings(read(rel));
  const h1 = tree.children.filter((c) => c.level === 1);
  if (!h1.length) {
    return [entryFromNode({ ...tree, title: basename(rel, '.md') }, { type: 'regra', category, chapter, ...extra })];
  }
  // texto antes do primeiro "#" é anexado ao primeiro bloco
  if (tree.lines.join('').trim()) h1[0].lines.unshift(...tree.lines);
  return h1.map((n) => entryFromNode(n, { type: 'regra', category, chapter, ...extra }));
}

const firstH1 = (rel) => {
  const tree = parseHeadings(read(rel));
  const n = tree.children.find((c) => c.level === 1) ?? { ...tree, title: basename(rel, '.md') };
  if (n !== tree && tree.lines.join('').trim()) n.lines.unshift(...tree.lines);
  return n;
};
const findNode = (node, re) => {
  for (const c of node.children) {
    if (re.test(c.title)) return c;
    const f = findNode(c, re);
    if (f) return f;
  }
  return null;
};
const boldField = (text, label) => {
  const m = text.match(new RegExp(`\\*\\*${label}\\.?\\*\\*\\.?\\s*(.+)`, 'i'));
  return m ? m[1].trim() : undefined;
};
const splitList = (s) =>
  s
    .replace(/\.$/, '')
    .split(/,\s*|\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/)
    .map((x) => x.trim())
    .filter(Boolean);

// ---------------------------------------------------------------- capítulos
const C0 = 'Introdução';
const C1 = 'Capítulo 1 — Construção de Personagem';
const C2 = 'Capítulo 2 — Perícias & Poderes';
const C3 = 'Capítulo 3 — Equipamento';
const C4 = 'Capítulo 4 — Magia';
const C5 = 'Capítulo 5 — Jogando';
const C6 = 'Capítulo 6 — O Mestre';

const D0 = '0.5 - INTRODUÇÃO';
const D1 = '1 — CONSTRUÇÃO DE PERSONAGEM';
const D2 = '2 — PERÍCIAS E PODERES';
const D3 = '3 — EQUIPAMENTO';
const D4 = '4 — MAGIA';
const D5 = '5 — JOGANDO';
const D6 = '6 — O MESTRE';

async function convertImages() {
  const dir = join(ROOT, '0 - Sumario/Images');
  if (!existsSync(dir)) return;
  let chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch {
    report.avisos.push('Playwright indisponível: imagens não incluídas.');
    return;
  }
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const f of readdirSync(dir)) {
    const ext = extname(f).toLowerCase().slice(1);
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext)) continue;
    const src = `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${readFileSync(join(dir, f)).toString('base64')}`;
    const out = await page.evaluate(
      async ({ src, maxW }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const scale = Math.min(1, maxW / img.naturalWidth);
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/webp', 0.82);
      },
      { src, maxW: f.startsWith('Mapa') ? 2400 : 1000 },
    );
    IMAGE_DATA[f] = out;
  }
  await browser.close();
}

await convertImages();

// Introdução
ruleNote(`${D0}/INTRODUÇÃO.md`, 'introducao', C0, { title: 'Introdução' });

// Capítulo 1 — regras de criação
ruleNote(`${D1}/Conceito de Personagem.md`, 'criacao', C1);
ruleNote(`${D1}/Atributos Básicos.md`, 'criacao', C1);
for (const f of ['Características Derivadas', 'Descrição', 'Alinhamento']) {
  const rel = `${D1}/Toques Finais/${f}.md`;
  if (existsSync(join(ROOT, rel))) ruleNote(rel, 'criacao', C1);
}

// Raças
ruleNote(`${D1}/Raças/Raças.md`, 'racas', C1, { order: 0 });
for (const rel of listMd(`${D1}/Raças`).filter((r) => !r.endsWith('/Raças.md'))) {
  const n = firstH1(rel);
  const hab = findNode(n, /Habilidades de Ra/i);
  const habText = hab ? hab.lines.join('\n') : '';
  const all = nodeFullMd(n);
  const bullets = [...habText.matchAll(/^\s*[*-]\s+\*\*(.+?)\*\*/gm)].map((m) => m[1].replace(/\.$/, '').trim());
  const fields = {};
  const attrs = bullets.find((b) => /[+–-]\d/.test(b) && /(Força|Destreza|Constituição|Inteligência|Sabedoria|Carisma|atributo)/i.test(b));
  if (attrs) fields.atributos = attrs;
  const desl = all.match(/deslocamento (?:é|de) (\d+)\s*m/i);
  fields.deslocamento = desl ? Number(desl[1]) : 9;
  const tam = all.match(/(?:seu )?tamanho (?:é )?(Minúsculo|Pequeno|Grande|Enorme)/i);
  fields.tamanho = tam ? titleCase(tam[1]) : 'Médio';
  const habs = bullets.filter((b) => b !== attrs);
  if (habs.length) fields.habilidades = habs.slice(0, 200);
  entryFromNode(n, { type: 'raca', category: 'racas', chapter: C1, mechanics: { fields } });
}

// Classes
ruleNote(`${D1}/Classes/Classes.md`, 'classes', C1, { order: 0 });
for (const rel of listMd(`${D1}/Classes`).filter((r) => !r.endsWith('/Classes.md'))) {
  const n = firstH1(rel);
  const all = nodeFullMd(n);
  const fields = {};
  const pv = boldField(all, 'Pontos de Vida');
  const pm = boldField(all, 'Pontos de Mana');
  const per = boldField(all, 'Perícias');
  const prof = boldField(all, 'Proficiências');
  const pvI = pv?.match(/com (\d+) pontos de vida \(?\+ Con(?:stituição)?\)?/i);
  const pvN = pv?.match(/(\d+) PV \(?\+ Con(?:stituição)?\)? por nível/i);
  const pmN = pm?.match(/(\d+) PM por nível/i);
  if (pvI) fields.pvIniciais = `${pvI[1]} + atributos.con`;
  if (pvN) fields.pvPorNivel = `${pvN[1]} + atributos.con`;
  if (pmN) fields.pmPorNivel = pmN[1];
  if (!pvI || !pvN || !pmN) report.avisos.push(`${basename(rel)}: PV/PM não reconhecidos automaticamente.`);
  if (per) {
    const i = per.search(/,?\s*mais \d+/i);
    const fixed = i >= 0 ? per.slice(0, i) : per;
    fields.pericias = splitList(fixed);
    if (i >= 0) fields.periciasEscolha = per.slice(i).replace(/^,\s*/, '').replace(/\.$/, '');
  }
  if (prof) fields.proficiencias = /^nenhuma/i.test(prof) ? [] : splitList(prof);
  // "Seu atributo-chave para lançar magias é Carisma" (o arcanista tem um por Caminho).
  const chave = [...new Set([...all.matchAll(/Seu atributo-chave para (?:lançar )?magias é (Força|Destreza|Constituição|Inteligência|Sabedoria|Carisma)/gu)].map((m) => m[1]))];
  if (chave.length) fields.atributoChave = chave;
  const progression = [];
  for (const m of all.matchAll(/^\|\s*(\d+)º\s*\|(.+)\|\s*$/gm)) {
    const cells = m[2].split('|').map((c) => c.trim()).filter((c) => c && c !== '—' && c !== '-');
    const step = { level: Number(m[1]), ...(cells.length ? { note: cells.join(' · ').slice(0, 1000) } : {}) };
    // "Poder de guerreiro" na tabela da classe vira uma escolha de poder neste nível.
    const pm = cells.join(', ').match(/poder de ([\p{L}]+)/iu);
    if (pm) step.choices = [{ id: `poder-${Number(m[1])}`, label: `Poder de ${pm[1].toLowerCase()}`, count: 1, from: { type: 'poder' } }];
    progression.push(step);
  }
  const mechanics = { fields };
  if (progression.length) mechanics.progression = progression.slice(0, 101);
  entryFromNode(n, { type: 'classe', category: 'classes', chapter: C1, mechanics });
}

// Origens
ruleNote(`${D1}/Origens/Origens.md`, 'origens', C1, { order: 0 });
for (const rel of listMd(`${D1}/Origens`).filter((r) => !r.endsWith('/Origens.md'))) {
  const n = firstH1(rel);
  const all = nodeFullMd(n);
  const fields = {};
  const itens = boldField(all, 'Itens');
  const ben = boldField(all, 'Benefícios');
  if (itens) fields.itens = splitList(itens);
  if (ben) fields.beneficios = ben.replace(/\.$/, '').split(/;\s*/).map((x) => x.trim()).filter(Boolean);
  entryFromNode(n, { type: 'origem', category: 'origens', chapter: C1, mechanics: { fields } });
}

// Divindades
ruleNote(`${D1}/Deuses/Deuses.md`, 'divindades', C1, { order: 0 });
for (const rel of listMd(`${D1}/Deuses`).filter((r) => !r.endsWith('/Deuses.md'))) {
  const n = firstH1(rel);
  const raw = read(rel);
  const fields = {};
  const map = {
    crencas: 'Crenças e Objetivos',
    simbolo: 'Símbolo Sagrado',
    energia: 'Canalizar Energia',
    armaPreferida: 'Arma Preferida',
  };
  for (const [k, label] of Object.entries(map)) {
    const v = boldField(raw, label);
    if (v) fields[k] = v.replace(/\.$/, '');
  }
  const dev = boldField(raw, 'Devotos');
  if (dev) fields.devotos = splitList(dev);
  const pc = boldField(raw, 'Poderes Concedidos');
  if (pc) fields.poderesConcedidos = splitList(pc);
  const ob = raw.match(/>\s*\[![^\]]*\]\s*Obriga[^\n]*\n((?:>.*\n?)+)/i);
  if (ob) fields.obrigacoes = ob[1].replace(/^>\s?/gm, '').trim().slice(0, 5000);
  entryFromNode(n, { type: 'divindade', category: 'divindades', chapter: C1, mechanics: { fields } });
}

// Capítulo 2 — perícias e poderes
for (const e of ruleNote(`${D2}/Perícias e Poderes.md`, 'pericias', C2, { order: 0 })) if (/^Poderes/i.test(e.title)) e.category = 'poderes';
const ATTR = { For: 'Força', Des: 'Destreza', Con: 'Constituição', Int: 'Inteligência', Sab: 'Sabedoria', Car: 'Carisma' };
for (const rel of listMd(`${D2}/Perícias`)) {
  const n = firstH1(rel);
  const fields = {};
  const head = n.lines.find((l) => l.trim());
  const m = head?.match(/^\*\*(For|Des|Con|Int|Sab|Car)((?:\s*•\s*[^*•]+)*)\*\*\s*$/);
  if (m) {
    fields.atributo = ATTR[m[1]];
    fields.somenteTreinada = /Treinada/i.test(m[2]);
    fields.penalidadeArmadura = /Armadura/i.test(m[2]);
    n.lines.splice(n.lines.indexOf(head), 1, `*${[ATTR[m[1]], ...m[2].split('•').map((x) => x.trim()).filter(Boolean)].join(' • ')}*`);
  } else report.avisos.push(`${basename(rel)}: atributo da perícia não reconhecido.`);
  const summary = summaryOf(cleanMd(n.lines.filter((l) => !/^\*[^*].*•|^\*(Força|Destreza|Constituição|Inteligência|Sabedoria|Carisma)\*$|^\*\*(For|Des|Con|Int|Sab|Car)\b/.test(l)).join('\n')));
  entryFromNode(n, { type: 'pericia', category: 'pericias', chapter: C2, summary, mechanics: { fields } });
}
const POWER_FILES = [
  ['Poderes de Combate', 'poderes-combate', 'Combate'],
  ['Poderes de Destino', 'poderes-destino', 'Destino'],
  ['Poderes de Magia', 'poderes-magia', 'Magia'],
  ['Poderes Concedidos', 'poderes-concedidos', 'Concedido'],
  ['Poderes da Tormenta', 'poderes-tormenta', 'Tormenta'],
];
for (const [file, category, tipo] of POWER_FILES) {
  const rel = `${D2}/Poderes Gerais/${file}.md`;
  if (!existsSync(join(ROOT, rel))) continue;
  const n = firstH1(rel);
  const intro = nodeText(n);
  if (intro.length > 40) addEntry({ type: 'regra', title: file, category, chapter: C2, summary: summaryOf(intro), sections: [{ id: 'descricao', title: 'Descrição', content: intro }], order: 0 });
  for (const p of n.children) {
    let title = p.title.trim();
    let deuses;
    const par = title.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    if (par && tipo === 'Concedido') {
      title = par[1];
      deuses = par[2].split(/,\s*/);
    }
    const content = cleanMd(nodeFullMd(p));
    const pre = content.match(/\*Pré-requisitos?:\*\s*([^\n]+)/i);
    const fields = { tipoPoder: tipo };
    if (pre) fields.preRequisitos = pre[1].trim().replace(/\.$/, '').slice(0, 5000);
    if (deuses) fields.devotos = deuses;
    addEntry({
      type: 'poder',
      title,
      category,
      chapter: C2,
      summary: summaryOf(content),
      tags: deuses,
      sections: [{ id: 'descricao', title: 'Descrição', content }],
      mechanics: { fields },
      id: `poder-${slug(title)}`,
    });
  }
}

// Capítulo 3 — equipamento
ruleNote(`${D3}/Equipamento.md`, 'regras-equipamento', C3);

function descriptions(md) {
  const map = new Map();
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(?:[*-]\s+)?\*\*([^*]+?)\.\*\*\s*(.*)$/);
    if (!m) continue;
    const body = [m[2]];
    let j = i + 1;
    // continuação: linhas seguintes que não começam outro item, título ou tabela
    while (j < lines.length && lines[j].trim() && !/^\s*(?:[*-]\s+)?\*\*[^*]+\.\*\*/.test(lines[j]) && !/^(#|\||>)/.test(lines[j])) body.push(lines[j++].trim());
    const key = norm(m[1].replace(/\\([<>])/g, '$1')); // "\<Ofício\>" no Markdown
    if (!map.has(key)) map.set(key, cleanMd(body.join('\n')));
  }
  return map;
}
function tableRows(md, fromRe, untilRe) {
  const lines = md.split('\n');
  let on = false;
  const rows = [];
  for (const l of lines) {
    if (fromRe.test(l)) on = true;
    else if (on && untilRe.test(l)) break;
    if (on && /^\|/.test(l) && !/^\|\s*:?-{3}/.test(l)) rows.push(l.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim().replace(/\\([<>])/g, '$1')));
  }
  return rows;
}
const num = (s) => {
  const v = Number(String(s).replace('–', '-').replace('+', '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};

{
  const rel = `${D3}/Armas/Armas.md`;
  const md = read(rel);
  ruleNote(rel, 'armas', C3, { order: 0, title: 'Armas — Regras' });
  const desc = descriptions(md);
  const rows = tableRows(md, /Tabela 3-3/, /^## /);
  let prof = '';
  let grupo = '';
  for (const r of rows) {
    if (/^Armas /.test(r[0]) && r[1] === 'Preço') {
      prof = r[0].replace(/^Armas /, '');
      continue;
    }
    if (/^\*\*/.test(r[0])) {
      grupo = r[0].replace(/\*\*/g, '');
      continue;
    }
    const [nome, preco, dano, critico, alcance, tipo, espacos] = r;
    if (!nome || /\(\d+\)/.test(nome)) continue; // munição: listada à parte
    const emp = /Leve/i.test(grupo) ? 'Leve' : /Duas Mãos/i.test(grupo) ? 'Duas mãos' : 'Uma mão';
    const proposito = /Distância/i.test(grupo) ? 'Ataque à distância' : 'Corpo a corpo';
    const fields = { proficiencia: titleCase(prof), empunhadura: emp, preco, dano, critico, alcance, tipoDano: tipo, espacos: num(espacos) };
    const d = desc.get(norm(nome));
    if (!d) report.avisos.push(`Arma sem descrição: ${nome}`);
    // Habilidades de armas no texto: "A katana é uma arma adaptável e ágil."
    const hab = norm([...(d ?? '').matchAll(/é uma arma ([^.]+)\./g)].map((m) => m[1]).join(' '));
    for (const w of ['agil', 'adaptavel', 'dupla', 'versatil', 'alongada', 'desbalanceada']) if (hab.split(" ").includes(w)) fields[w] = true;
    Object.assign(fields, ARMAS[`arma-${slug(nome)}`] ?? {});
    addEntry({
      type: 'arma',
      title: nome.charAt(0).toUpperCase() + nome.slice(1),
      category: 'armas',
      chapter: C3,
      tags: [titleCase(prof), proposito, emp],
      summary: d ? summaryOf(d) : undefined,
      sections: [{ id: 'descricao', title: 'Descrição', content: d ?? `${proposito}, ${emp.toLowerCase()}.` }],
      // Desbalanceada: "impõe uma penalidade de –2 em testes de ataque" (vale só para esta arma).
      mechanics: { fields, ...(fields.desbalanceada ? { modifiers: [{ target: 'ataque', op: 'add', value: '-2', source: 'Desbalanceada' }] } : {}) },
      id: `arma-${slug(nome)}`,
    });
  }
  for (const r of tableRows(md, /Tabela 3-4/, /^(## |\*\*Tabela)/).filter((x) => x[0] !== 'Item')) {
    const [nome, preco, espacos] = r;
    const d = desc.get(norm(nome));
    addEntry({
      type: 'item',
      title: nome,
      category: 'armas',
      chapter: C3,
      tags: ['Munição'],
      summary: d ? summaryOf(d) : undefined,
      sections: d ? [{ id: 'descricao', title: 'Descrição', content: d }] : [],
      mechanics: { fields: { categoriaItem: 'Munição', preco, espacos: num(espacos) } },
      id: `municao-${slug(nome)}`,
    });
  }
}

{
  const rel = `${D3}/Armaduras e Escudos.md`;
  const md = read(rel);
  ruleNote(rel, 'armaduras-escudos', C3, { order: 0, title: 'Armaduras e Escudos — Regras' });
  const desc = descriptions(md);
  let cat = '';
  for (const r of tableRows(md, /Tabela 3-5/, /^## /)) {
    if (r[1] === 'Preço') continue;
    if (/^\*\*/.test(r[0])) {
      cat = r[0].replace(/\*\*/g, '');
      continue;
    }
    const [nome, preco, bonus, pen, espacos] = r;
    if (!nome) continue;
    const categoria = /Leves/.test(cat) ? 'Armadura leve' : /Pesadas/.test(cat) ? 'Armadura pesada' : 'Escudo';
    const d = desc.get(norm(nome));
    if (!d) report.avisos.push(`Armadura sem descrição: ${nome}`);
    addEntry({
      type: 'armadura',
      title: nome.charAt(0).toUpperCase() + nome.slice(1),
      category: 'armaduras-escudos',
      chapter: C3,
      tags: [categoria],
      summary: d ? summaryOf(d) : undefined,
      sections: d ? [{ id: 'descricao', title: 'Descrição', content: d }] : [],
      mechanics: { fields: { categoria, preco, bonusDefesa: num(bonus), penalidade: num(pen), espacos: num(espacos) } },
      id: `armadura-${slug(nome)}`,
    });
  }
}

{
  const rel = `${D3}/Itens Gerais.md`;
  const md = read(rel);
  ruleNote(rel, 'itens-gerais', C3, { order: 0, title: 'Itens Gerais — Regras' });
  const desc = descriptions(md);
  const groups = ['', ''];
  for (const r of tableRows(md, /Tabela 3-6/, /^## /)) {
    if (r[0] === 'Item') continue;
    for (const side of [0, 1]) {
      const [nome, preco, espacos] = r.slice(side * 3, side * 3 + 3);
      if (!nome) continue;
      if (/^\*\*/.test(nome)) {
        groups[side] = nome.replace(/\*\*/g, '').replace(/\s*\(continuação\)/i, '').trim();
        continue;
      }
      if (/Servi/i.test(groups[side]) || !preco) continue;
      let d = desc.get(norm(nome));
      // variações ("Cavalo de guerra") usam a descrição do item base
      for (let w = norm(nome).split(' '); !d && w.length > 1; w = w.slice(0, -1)) d = desc.get(w.slice(0, -1).join(' '));
      if (!d) report.avisos.push(`Item sem descrição: ${nome}`);
      addEntry({
        type: 'item',
        title: nome.charAt(0).toUpperCase() + nome.slice(1),
        category: 'itens-gerais',
        chapter: C3,
        tags: [groups[side]],
        summary: d ? summaryOf(d) : undefined,
        sections: d ? [{ id: 'descricao', title: 'Descrição', content: d }] : [],
        mechanics: { fields: { categoriaItem: groups[side], preco, espacos: num(espacos) } },
        id: `item-${slug(nome)}`,
      });
    }
  }
}
ruleNote(`${D3}/Itens Superiores.md`, 'itens-superiores', C3);

// Capítulo 4 — magia
{
  // Nota única: "# Magias", "# Lista de Magias Arcanas", "# Lista de Magias Divinas", "# Descrição das Magias".
  const PARTS = ['Lista de Magias Arcanas', 'Lista de Magias Divinas', 'Descrição das Magias'];
  const rel = `${D4}/Magias.md`;
  if (!existsSync(join(ROOT, `${D4}/Descrição das Magias.md`))) {
    const lines = readRaw(rel).split('\n');
    const starts = PARTS.map((p) => lines.findIndex((l) => l.trim() === `# ${p}`));
    if (starts.some((i) => i < 0)) throw new Error(`${rel}: faltam os títulos ${PARTS.filter((_, i) => starts[i] < 0).join(', ')}`);
    const cuts = [0, ...starts, lines.length];
    VIRTUAL.set(rel, lines.slice(cuts[0], cuts[1]).join('\n').trimEnd() + '\n');
    PARTS.forEach((p, i) => VIRTUAL.set(`${D4}/${p}.md`, lines.slice(cuts[i + 1], cuts[i + 2]).join('\n').trimEnd() + '\n'));
  }
}
ruleNote(`${D4}/Magias.md`, 'regras-magia', C4);
const spellNames = new Map();
for (const f of ['Lista de Magias Arcanas', 'Lista de Magias Divinas']) {
  const rel = `${D4}/${f}.md`;
  ruleNote(rel, 'regras-magia', C4);
  for (const m of read(rel).matchAll(/^\s*[*-]\s+\*\*(.+?)\.?\*\*/gm)) spellNames.set(norm(m[1]), m[1].replace(/\.$/, ''));
}
{
  const n = firstH1(`${D4}/Descrição das Magias.md`);
  const STAT_KEYS = { execução: 'execucao', alcance: 'alcance', duração: 'duracao', resistência: 'resistencia' };
  for (const s of n.children) {
    const name = spellNames.get(norm(s.title)) ?? titleCase(s.title);
    if (!spellNames.has(norm(s.title))) report.avisos.push(`Magia fora das listas (nome ajustado automaticamente): ${name}`);
    const body = s.lines.join('\n');
    const head = body.match(/^\*\*(Arcana|Divina|Universal) (\d) \((.+?)\)\*\*/m);
    const fields = {};
    if (head) {
      fields.tipo = head[1];
      fields.circulo = `${head[2]}º`;
      fields.escola = head[3];
    } else report.avisos.push(`Magia sem cabeçalho reconhecido: ${name}`);
    const stats = body.match(/^\*\*Execução:\*\*.*$/m)?.[0] ?? '';
    const alvo = [];
    for (const part of stats.split(/;\s*(?=\*\*)/)) {
      const m = part.match(/^\*\*([^:*]+):\*\*\s*(.+?)\.?\s*$/);
      if (!m) continue;
      const key = m[1].trim().toLowerCase();
      if (STAT_KEYS[key]) fields[STAT_KEYS[key]] = m[2];
      else alvo.push(`${m[1].trim()}: ${m[2]}`);
    }
    if (alvo.length) fields.alvoArea = alvo.join('; ');
    const apr = body.match(/\*\*Aprimoramentos:\*\*\s*\n([\s\S]*?)(?:\n\s*---|\s*$)/);
    if (apr) fields.aprimoramentos = cleanMd(apr[1]).slice(0, 5000);
    const content = cleanMd(nodeFullMd(s));
    const category = fields.tipo === 'Divina' ? 'magias-divinas' : fields.tipo === 'Universal' ? 'magias-universais' : 'magias-arcanas';
    addEntry({
      type: 'magia',
      title: name,
      category,
      chapter: C4,
      tags: [fields.tipo, fields.circulo && `${fields.circulo} círculo`, fields.escola].filter(Boolean),
      summary: summaryOf(content.replace(/^\*\*(Arcana|Divina|Universal)[^\n]*\n/m, '').replace(/^\*\*Execução:\*\*[^\n]*\n/m, '')),
      sections: [{ id: 'descricao', title: 'Descrição', content }],
      mechanics: { fields },
      id: `magia-${slug(name)}`,
    });
  }
}

// Capítulo 5 — jogando
ruleNote(`${D5}/Interpretação.md`, 'regras-gerais', C5);
ruleNote(`${D5}/Regras do Jogo.md`, 'regras-gerais', C5);
ruleNote(`${D5}/Combate.md`, 'combate', C5);

// Capítulo 6 — o mestre
for (const f of ['O Mestre', 'Sessões, Aventuras e Campanhas', 'NPCs', 'Ambientes de Aventura', 'Tempo entre Aventuras']) {
  const rel = `${D6}/${f}.md`;
  if (existsSync(join(ROOT, rel))) ruleNote(rel, 'mestrando', C6);
}

// Capítulo 7 — ameaças
const C7 = 'Capítulo 7 — Ameaças';
const D7 = '7 — AMEAÇAS';
const C8 = 'Capítulo 8 — Recompensas';
const D8 = '8 — RECOMPENSAS';
const has = (rel) => existsSync(join(ROOT, rel));

for (const f of ['Ameaças', 'Criaturas', 'Perigos', 'Fichas de NPCs']) if (has(`${D7}/${f}.md`)) ruleNote(`${D7}/${f}.md`, 'ameacas', C7);

const ND_RE = /^\*\*(.+?)\s+(Minúsculo|Pequeno|Médio|Grande|Enorme|Colossal)\s+—\s+ND\s+([^*]+?)\*\*\s*$/m;
const creatureNames = new Map();
if (has(`${D7}/Criaturas.md`)) {
  for (const r of tableRows(read(`${D7}/Criaturas.md`), /Tabela 7-1/, /^#/)) {
    for (const side of [0, 3]) if (r[side] && r[side] !== 'Criatura') creatureNames.set(norm(r[side]), r[side]);
  }
}
const statLine = (text, label) => {
  const m = text.match(new RegExp(`\\*\\*${label}\\*\\*\\s*([^\\n]*)`));
  return m ? plain(m[1]).replace(/\s*,?\s*\*\*.*$/, '').trim() : undefined;
};
const hasND = (n) => ND_RE.test(n.lines.join('\n'));
function creatureEntry(node, group, groupIntro) {
  const text = n2text(node);
  const m = text.match(ND_RE);
  const raw = node.title.replace(/\*\*/g, '').trim();
  const title = creatureNames.get(norm(raw)) ?? (raw === raw.toUpperCase() ? titleCase(raw) : raw);
  const line = (re) => (text.match(re)?.[1] ?? '').trim();
  const fields = {
    nd: m[3].trim(),
    tipoCriatura: plain(m[1]),
    tamanho: m[2],
  };
  const ini = text.match(/\*\*Iniciativa\*\*\s*([^,\n]+),\s*\*\*Percepção\*\*\s*([^\n]*)/);
  if (ini) {
    fields.iniciativa = ini[1].trim();
    fields.percepcao = plain(ini[2]);
  }
  const def = Number(line(/\*\*Defesa\*\*\s*(\d+)/));
  if (def) fields.defesa = def;
  const pv = Number(line(/\*\*Pontos de Vida\*\*\s*(\d+)/));
  if (pv) fields.pv = pv;
  const pm = Number(line(/\*\*Pontos de Mana\*\*\s*(\d+)/));
  if (pm) fields.pm = pm;
  const desl = statLine(text, 'Deslocamento');
  if (desl) fields.deslocamento = desl;
  const atks = text.split('\n').filter((l) => /^\*\*(Corpo a Corpo|À Distância)\*\*/.test(l)).map(plain);
  if (atks.length) fields.ataques = atks.join('\n');
  const attrs = text.split('\n').find((l) => /^\*\*For\*\*/.test(l));
  if (attrs) fields.atributos = plain(attrs);
  const per = line(/\*\*Perícias\*\*\s*([^\n]+)/);
  if (per) fields.pericias = plain(per);
  const tes = line(/\*\*Tesouro\*\*\s*([^\n]+)/);
  if (tes) fields.tesouro = plain(tes).replace(/\.$/, '');
  const sections = [{ id: 'ficha', title: 'Ficha', content: cleanMd(text) }];
  const used = new Set(['ficha']);
  sections.push(...toSections(node, used));
  if (groupIntro) sections.push({ id: 'grupo', title: group, content: groupIntro });
  const desc = text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !p.startsWith('**') && !p.startsWith('---')).pop();
  return addEntry({
    id: `criatura-${slug(title)}`,
    type: 'ameaca',
    title,
    category: 'criaturas',
    chapter: C7,
    tags: [group, `ND ${fields.nd}`],
    summary: desc ? truncate(plain(desc), 300) : undefined,
    sections,
    mechanics: { fields },
  });
}
function n2text(n) {
  return n.lines.join('\n');
}
for (const f of ['Masmorras', 'Ermos', 'Os Puristas', 'Reino dos Mortos', 'Os Duyshidakk', 'Os Sszzaazitas', 'Os Trolls Nobres', 'Os Dragões', 'A Tormenta']) {
  const rel = `${D7}/${f}.md`;
  if (!has(rel)) {
    report.avisos.push(`Nota ausente: ${rel}`);
    continue;
  }
  const root = firstH1(rel);
  const group = root.title;
  const others = [];
  for (const c of root.children) {
    if (hasND(c)) creatureEntry(c, group);
    else if (c.children.some(hasND)) {
      const intro = nodeText(c);
      const label = c.title === c.title.toUpperCase() ? titleCase(c.title) : c.title;
      for (const k of c.children) {
        if (hasND(k)) creatureEntry(k, group, intro ? `**${label}.** ${intro}` : undefined);
        else others.push(k);
      }
    } else others.push(c);
  }
  entryFromNode({ ...root, children: others }, { type: 'regra', category: 'ameacas', chapter: C7, title: `${group} — Criaturas`, tags: ['Grupo de criaturas'] });
}

// Capítulo 8 — recompensas
for (const f of ['Recompensas', 'Tesouros']) if (has(`${D8}/${f}.md`)) ruleNote(`${D8}/${f}.md`, 'recompensas', C8);
for (const f of ['Itens Mágicos', 'Poções e Pergaminhos']) if (has(`${D8}/${f}.md`)) ruleNote(`${D8}/${f}.md`, 'itens-magicos', C8);

/** Separa parágrafos "**Nome.** texto" (com listas e continuação) do restante do bloco. */
function splitItems(lines) {
  const items = [];
  const rest = [];
  let cur = null;
  for (const l of lines) {
    const m = l.match(/^\*\*([^*]+?)\.\*\*\s*(.*)$/);
    if (m && !/^Tabela/i.test(m[1])) {
      cur = { name: m[1].trim(), body: [m[2]] };
      items.push(cur);
      continue;
    }
    if (cur) {
      const last = cur.body[cur.body.length - 1];
      if (/^\*\*Tabela/.test(l) || /^(#|---)/.test(l)) cur = null;
      else if (!l.trim()) cur.body.push(l);
      else if (!last.trim() && !/^\s*[-*]\s|^\s+\S/.test(l)) cur = null;
      else {
        cur.body.push(l);
        continue;
      }
      if (cur) continue;
    }
    rest.push(l);
  }
  for (const it of items) while (it.body.length && !it.body[it.body.length - 1].trim()) it.body.pop();
  return { items, rest };
}
/** Preço e categoria pelas tabelas "| d% | Nome | Preço |". */
function priceMap(md, specs) {
  const map = new Map();
  for (const [re, cat] of specs) {
    for (const r of tableRows(md, re, /^\*\*Tabela|^#/)) if (r[1] && r[2] && r[1] !== 'Preço') map.set(norm(r[1].replace(/[¹²³]/g, '')), { preco: r[2], categoria: cat });
  }
  return map;
}
function magicFile(file, plan) {
  const rel = `${D8}/${file}.md`;
  if (!has(rel)) return report.avisos.push(`Nota ausente: ${rel}`);
  const md = read(rel);
  const root = firstH1(rel);
  const prices = priceMap(md, plan.tables ?? []);
  const sections = [];
  const used = new Set(['descricao']);
  for (const c of root.children) {
    const kind = plan.sections[c.title];
    if (!kind) {
      sections.push(...toSections({ children: [c] }, used));
      continue;
    }
    const { items, rest } = splitItems(c.lines);
    for (const it of items) {
      const p = prices.get(norm(it.name));
      const body = cleanMd(it.body.join('\n'));
      const fields = { tipoItem: kind.tipo };
      if (p?.categoria ?? kind.categoria) fields.categoriaMagica = p?.categoria ?? kind.categoria;
      if (p?.preco) fields.preco = p.preco;
      addEntry({
        id: `${kind.prefix}-${slug(it.name)}`,
        type: 'item-magico',
        title: it.name,
        category: 'itens-magicos',
        chapter: C8,
        tags: [kind.tipo],
        summary: summaryOf(body),
        sections: [{ id: 'descricao', title: 'Descrição', content: body }],
        mechanics: { fields },
      });
    }
    const restText = cleanMd(rest.join('\n'));
    let id = slug(c.title, 60);
    while (used.has(id)) id += '-2';
    used.add(id);
    if (restText) sections.push({ id, title: c.title, content: restText });
    if (!items.length) report.avisos.push(`Sem itens em ${file} › ${c.title}`);
  }
  const intro = nodeText(root);
  addEntry({
    type: 'regra',
    title: plan.title ?? root.title,
    category: 'itens-magicos',
    chapter: C8,
    summary: summaryOf(intro),
    sections: [...(intro ? [{ id: 'descricao', title: 'Descrição', content: intro }] : []), ...sections],
  });
}
magicFile('Armas Mágicas', {
  title: 'Armas Mágicas',
  tables: [[/^\*\*Tabela 8-9/, undefined]],
  sections: {
    Encantos: { tipo: 'Encanto de arma', prefix: 'encanto-arma' },
    'Armas Específicas': { tipo: 'Arma específica', prefix: 'arma-magica' },
  },
});
magicFile('Armaduras e Escudos Mágicos', {
  title: 'Armaduras & Escudos Mágicos',
  tables: [[/^\*\*Tabela 8-11/, undefined]],
  sections: {
    'Encantos de Armaduras e Escudos': { tipo: 'Encanto de armadura/escudo', prefix: 'encanto-armadura' },
    'Armaduras Específicas': { tipo: 'Armadura específica', prefix: 'armadura-magica' },
    'Escudos Específicos': { tipo: 'Escudo específico', prefix: 'escudo-magico' },
  },
});
magicFile('Acessórios', {
  tables: [
    [/Tabela 8-13/, 'Menor'],
    [/Tabela 8-14/, 'Médio'],
    [/Tabela 8-15/, 'Maior'],
  ],
  sections: { 'Descrição dos Acessórios': { tipo: 'Acessório', prefix: 'acessorio' } },
});
if (has(`${D8}/Artefatos.md`)) {
  const root = firstH1(`${D8}/Artefatos.md`);
  for (const c of root.children) {
    const n = { ...c, title: c.title };
    entryFromNode(n, { type: 'item-magico', category: 'itens-magicos', chapter: C8, tags: ['Artefato'], id: `artefato-${slug(c.title)}`, mechanics: { fields: { tipoItem: 'Artefato', categoriaMagica: 'Artefato' } } });
  }
  entryFromNode({ ...root, children: [] }, { type: 'regra', category: 'itens-magicos', chapter: C8 });
}

// ------------------------------------------------ Capítulo 9 — Mundo de Arton
const C9 = 'Capítulo 9 — Mundo de Arton';
const D9 = '9 — MUNDO DE ARTON';
/** Tira uma nota em caixa ("> [!NOTE] Título") do texto; devolve [texto restante, conteúdo]. */
function takeCallout(md, title) {
  const lines = md.split('\n');
  const i = lines.findIndex((l) => /^>\s*\[!\w+\][+-]?\s*(.*)$/.test(l) && l.replace(/^>\s*\[!\w+\][+-]?\s*/, '').trim() === title);
  if (i < 0) return [md, null];
  let j = i;
  while (j + 1 < lines.length && lines[j + 1].startsWith('>')) j++;
  const body = lines.slice(i + 1, j + 1).map((l) => l.replace(/^>\s?/, '')).join('\n');
  let k = j + 1;
  while (k < lines.length && (!lines[k].trim() || /^\^[\w-]+$/.test(lines[k].trim()))) k++;
  return [[...lines.slice(0, i), '', ...lines.slice(k)].join('\n'), cleanMd(body)];
}
const lore = (title, content, category, tags) =>
  addEntry({ id: `arton-${slug(title)}`, type: 'local', title, category, chapter: C9, tags, summary: summaryOf(content), sections: [{ id: 'descricao', title: 'Descrição', content }] });
const loreNode = (n, category, tags, extra = {}) => entryFromNode(n, { id: `arton-${slug(n.title)}`, type: 'local', category, chapter: C9, tags, ...extra });

if (has(`${D9}/Mundo de Arton.md`)) for (const n of parseHeadings(read(`${D9}/Mundo de Arton.md`)).children) loreNode(n, 'mundo', ['Arton']);
if (has(`${D9}/História Parcial.md`)) for (const n of parseHeadings(read(`${D9}/História Parcial.md`)).children) loreNode(n, 'historia', ['História']);
if (has(`${D9}/O Reinado.md`)) {
  let md = read(`${D9}/O Reinado.md`);
  let nomes;
  [md, nomes] = takeCallout(md, 'Nomes em Arton');
  if (nomes) lore('Nomes em Arton', nomes, 'mundo', ['Arton']);
  const root = parseHeadings(md).children[0];
  loreNode({ ...root, children: [] }, 'reinado', ['Reinado']);
  for (const c of root.children) loreNode(c, 'reinado', ['Reinado', c.title.split(':')[0].trim()]);
} else report.avisos.push(`Nota ausente: ${D9}/O Reinado.md`);
if (has(`${D9}/Além do Reinado.md`)) {
  let md = read(`${D9}/Além do Reinado.md`);
  let confins;
  [md, confins] = takeCallout(md, 'Os Confins de Arton');
  if (confins) lore('Os Confins de Arton', confins, 'alem-do-reinado', ['Além do Reinado']);
  const root = parseHeadings(md).children[0];
  if (nodeText(root)) loreNode({ ...root, children: [] }, 'alem-do-reinado', ['Além do Reinado']);
  for (const c of root.children) loreNode(c, 'alem-do-reinado', ['Além do Reinado']);
} else report.avisos.push(`Nota ausente: ${D9}/Além do Reinado.md`);

// Mapa de Arton
if (IMAGE_DATA['Mapa de Arton.jpg']) {
  addEntry({
    type: 'local',
    title: 'Mapa de Arton',
    category: 'mundo',
    image: IMAGE_DATA['Mapa de Arton.jpg'],
    summary: 'Mapa do continente de Arton.',
    sections: [],
  });
}

// Notas que ficaram de fora (para conferência)
const seen = new Set();
const walk = (rel) => {
  for (const f of readdirSync(join(ROOT, rel))) {
    const p = rel ? `${rel}/${f}` : f;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p);
    else if (f.endsWith('.md')) seen.add(p);
  }
};
walk('');

// ---------------------------------------------------------------- tabelas
const tables = [];
{
  const tableIds = new Set();
  for (const rel of [...seen].sort()) {
    if (rel.startsWith('0 - Sumario')) continue;
    const lines = read(rel).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].match(/^\*\*(Tabela [\d-]+[^*]*?)\*\*\s*$/);
      if (!t) continue;
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const rows = [];
      while (j < lines.length && /^\|/.test(lines[j])) {
        if (!/^\|\s*:?-{3}/.test(lines[j])) rows.push(lines[j].replace(/^\||\|\s*$/g, '').split('|').map((c) => c.replace(/\*\*/g, '').trim()));
        j++;
      }
      if (rows.length < 2) continue;
      const title = t[1].replace(/\s*\(Continuação\)\s*$/i, '').trim();
      let id = slug(title, 80);
      const existing = tables.find((x) => x.id === id);
      if (existing) {
        existing.rows.push(...rows.slice(1).map((cells) => ({ cells: cells.slice(0, 30).map((c) => c.slice(0, 2000)) })));
        continue;
      }
      if (tableIds.has(id)) id = `${id}-${tableIds.size}`;
      tableIds.add(id);
      tables.push({
        id,
        title,
        columns: rows[0].slice(0, 30).map((c, k) => (c || `Coluna ${k + 1}`).slice(0, 120)),
        rows: rows.slice(1, 2001).map((cells) => ({ cells: cells.slice(0, 30).map((c) => c.slice(0, 2000)) })),
        references: [{ source: SOURCE }],
      });
    }
  }
}

// ---------------------------------------------------------------- regras globais
// Variáveis fornecidas pela ficha do Tormenta20 (src/systems/tormenta20/character.ts):
// atributos.<for|des|con|int|sab|car>, nivel, raca.deslocamento,
// classe.pvIniciais / classe.pvSubsequentes / classe.pmTotal (já com multiclasse),
// equipamento.armadura / escudo / armaduraPesada / penalidade, pericias.<id>.
// Fórmulas por item (avaliadas uma vez para cada perícia, arma ou magia):
// valorPericia (pericia.atributo/treinada/armadura/outros), bonusAtaque e bonusDano
// (arma.distancia), custoMagia (magia.circulo).
// Poderes de classe: lista "*   **Nome.** texto" logo depois de "**Poder de <Classe>.**".
// Cada um vira um assunto (o texto é o mesmo do livro) e a escolha do nível aponta para eles.
const allText = (e) => (e.sections ?? []).flatMap(function walk(s) { return [s.content ?? '', ...(s.sections ?? []).flatMap(walk)]; }).join('\n');
const PRE = /\s*\*Pr[ée]-requisitos?:\*\s*(.+?)\.?\s*$/;
for (const cls of entries.filter((e) => e.type === 'classe')) {
  const text = allText(cls);
  const start = text.search(/\*\*Poder(?:es)? de [^*]+\.\*\*/);
  if (start < 0) { report.avisos.push(`${cls.title}: lista de poderes de classe não encontrada`); continue; }
  const lines = text.slice(start).split('\n').slice(1);
  const ids = [];
  let begun = false;
  for (const raw of lines) {
    // Quadros ("> ...") no meio da lista também trazem poderes (ex.: Julgamentos Divinos, Posturas de Combate).
    const quoted = /^>/.test(raw);
    const line = raw.replace(/^>\s?/, '');
    const m = line.match(/^\*\s+\*\*([^*]+?)\.\*\*\s*(.*)$/);
    if (!m) { if (line.trim() === '' || !begun || quoted) continue; break; }
    begun = true;
    let body = m[2].trim();
    const fields = { tipoPoder: `Classe (${cls.title})` };
    const pm = body.match(PRE);
    if (pm) { fields.preRequisitos = pm[1].trim(); body = body.replace(PRE, '').trim(); }
    const e = addEntry({ id: `poder-${cls.id}-${slug(m[1])}`, type: 'poder', title: m[1].trim(), category: 'poderes-classe', chapter: C1, sections: [{ id: 'descricao', title: 'Descrição', content: m[2].trim() }], mechanics: { fields } });
    ids.push(e.id);
  }
  if (!ids.length) { report.avisos.push(`${cls.title}: nenhum poder de classe lido`); continue; }
  for (const step of cls.mechanics?.progression ?? []) for (const ch of step.choices ?? []) ch.from = { type: 'poder', entries: ids };
}

// Origens: o poder próprio (bloco "> **Nome**") vira assunto; os benefícios ficam separados em perícias e poderes.
for (const o of entries.filter((e) => e.type === 'origem')) {
  const text = allText(o);
  const own = [];
  for (const m of text.matchAll(/^> \*\*([^*]+)\*\*\s*\n((?:>.*\n?)*)/gm)) {
    const body = m[2].split('\n').map((l) => l.replace(/^>\s?/, '')).join('\n').trim();
    if (!body) continue;
    const e = addEntry({ id: `poder-origem-${slug(m[1])}`, type: 'poder', title: m[1].trim(), category: 'poderes-origem', chapter: C1, sections: [{ id: 'descricao', title: 'Descrição', content: body }], mechanics: { fields: { tipoPoder: `Origem (${o.title})` } } });
    own.push(e);
  }
  const f = o.mechanics?.fields ?? {};
  const skills = [];
  const powers = [];
  for (const b of f.beneficios ?? []) {
    const m = b.match(/^(.*)\((per[íi]cias?|poder(?:es)?)\)\s*$/i);
    if (!m) continue;
    const names = m[1].split(/,\s*/).map((x) => x.trim()).filter(Boolean);
    (/^per/i.test(m[2]) ? skills : powers).push(...names);
  }
  if (skills.length) f.beneficiosPericias = skills;
  if (powers.length) f.beneficiosPoderes = powers;
  if (own.length === 1) f.poderOrigem = own[0].id;
}

// Golem (Chassi): "+2 na Defesa, mas possui penalidade de armadura –2" — a penalidade vale nas perícias que a sofrem.
{
  const golem = entries.find((e) => e.id === 'golem');
  const penal = entries.filter((e) => e.type === 'pericia' && e.mechanics?.fields?.penalidadeArmadura).map((e) => e.id);
  if (golem && penal.length) EFEITOS.golem = [{ target: 'defesa', op: 'add', value: '2' }, ...penal.map((id) => ({ target: `pericias.${id}`, op: 'add', value: '-2' }))];
}

// Efeitos numéricos transcritos (scripts/lib/t20-efeitos.mjs).
let efeitosAplicados = 0;
for (const e of entries) {
  const mods = EFEITOS[e.id];
  if (!mods) continue;
  e.mechanics = { ...(e.mechanics ?? {}), modifiers: mods.map((m) => ({ ...m, source: e.title })) };
  efeitosAplicados++;
}
// Tamanho da raça (Tabela 1-21): modificador de Furtividade e de manobras.
for (const e of entries.filter((x) => x.type === 'raca')) {
  const mod = TAMANHOS[String(e.mechanics?.fields?.tamanho ?? '')];
  if (!mod) continue;
  e.mechanics = {
    ...(e.mechanics ?? {}),
    modifiers: [...(e.mechanics?.modifiers ?? []), { target: 'pericias.furtividade', op: 'add', value: String(mod[0]), source: 'Tamanho' }, { target: 'manobra', op: 'add', value: String(mod[1]), source: 'Tamanho' }],
  };
}
// Ataques sem arma do inventário (desarmado, armas naturais).
for (const [id, ataques] of Object.entries(ATAQUES)) {
  const e = entries.find((x) => x.id === id);
  if (!e) { report.avisos.push(`ataques: ${id} sem assunto`); continue; }
  e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), ataques } };
}
// Golpe Pessoal: efeitos do quadro "Efeitos do Golpe Pessoal" ("> **Brutal (+1 PM).** texto").
{
  const md = read(`${D1}/Classes/Guerreiro.md`);
  const box = md.slice(md.indexOf('Efeitos do Golpe Pessoal'));
  const efeitos = [];
  for (const m of box.matchAll(/^>\s*\*\*([^(*]+?)\s*\(([^)]*)\)\.\*\*\s*(.+)$/gm)) {
    const nome = m[1].trim();
    const custo = m[2].replace(/[–−]/g, '-');
    const n = Number((/(-?\d+)\s*PM/.exec(custo) ?? [])[1] ?? 0);
    const max = /duas vezes/.test(m[3]) ? 2 : /mais vezes/.test(m[3]) ? 5 : 1;
    const rot = /custo da magia/i.test(custo) ? `${nome} (+ custo da magia)` : nome;
    // Marcas: Preciso ("rola dois dados e usa o melhor"), Sacrifício ("perde 10 PV"), Perto da Morte ("um quarto de seus PV").
    const flags = [
      /rola dois dados e usa o melhor/i.test(m[3]) ? 'vantagem' : '',
      /perde (\d+) PV/i.test(m[3]) ? `perdaPV:${/perde (\d+) PV/i.exec(m[3])[1]}` : '',
      /um quarto de seus PV/i.test(m[3]) ? 'limitePV:0.25' : '',
      // Teleguiado, Penetrante, Impactante, Amplo, Distante, Lento, Ricocheteante e Conjurador (pelo texto de cada efeito).
      /ignora penalidades por camuflagem ou cobertura leves/i.test(m[3]) ? 'teleguiado' : '',
      /ignora (\d+) pontos de RD/i.test(m[3]) ? `ignoraRD:${/ignora (\d+) pontos de RD/i.exec(m[3])[1]}` : '',
      /empurra o alvo 1,5m para cada 10 pontos de dano/i.test(m[3]) ? 'empurra' : '',
      /atinge todas as criaturas/i.test(m[3]) ? 'area' : '',
      /aumenta o alcance em um passo/i.test(m[3]) ? 'alcance:1' : '',
      /exige uma ação completa/i.test(m[3]) ? 'acaoCompleta' : '',
      /só pode ser usado com armas de arremesso/i.test(m[3]) ? 'arremesso' : '',
      /magia de 1º ou 2º círculos/i.test(m[3]) ? 'magia:2' : '',
    ].filter(Boolean).join(',');
    efeitos.push(`${slug(nome).replace(/-(.)/g, (_, c) => c.toUpperCase())}|${rot}|${n}|${max}|${m[3].trim().replace(/\|/g, '/').slice(0, 300)}|${flags}`);
  }
  const e = entries.find((x) => x.id === 'poder-guerreiro-golpe-pessoal');
  if (e && efeitos.length) e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), efeitosGolpe: efeitos } };
  else report.avisos.push('Golpe Pessoal: efeitos não encontrados');
}
// Escolas da escolha de Especialista em Escola: confere com as escolas das magias.
{
  const escolas = new Set(entries.filter((x) => x.type === 'magia').map((x) => slug(String(x.mechanics?.fields?.escola ?? '')).replace(/-/g, '')));
  for (const o of ESCOLHAS_PODER['poder-arcanista-especialista-em-escola'].escolhaOpcoes) if (!escolas.has(o.split('|')[0])) report.avisos.push(`escola sem magias: ${o}`);
}
// Engenhosidade (inventor): "pode gastar 2 PM para somar a sua Inteligência no teste. Não em testes de ataque."
{
  const nonAttack = entries.filter((e) => e.type === 'pericia' && !['luta', 'pontaria'].includes(e.id)).map((e) => e.id);
  // Encontrar Fraqueza (7º): "Se ele estiver de armadura ou for um construto, você recebe +2 em seus testes de ataque contra ele."
  SITUACOES.inventor = {
    situacoes: ['engenhosidade|Engenhosidade|1|1', 'encontrarFraqueza|Encontrar Fraqueza (alvo de armadura ou construto)|1|7'],
    modifiers: [
      ...nonAttack.map((id) => ({ target: `pericias.${id}`, op: 'add', value: 'atributos.int', condition: 'situacao.engenhosidade > 0' })),
      { target: 'ataque', op: 'add', value: '2', condition: 'situacao.encontrarFraqueza > 0' },
    ],
  };
  // Especialista (ladino): "pode gastar 1 PM para dobrar seu bônus de treinamento. Você não pode usar esta habilidade em testes de ataque."
  // A Pessoa Certa para o Trabalho (20º): 5 PM para +10 num teste de perícia da lista de ladino (ou ataque furtivo).
  const ladino = entries.find((e) => e.id === 'ladino');
  const lf = ladino?.mechanics?.fields ?? {};
  const nomes = [...(lf.pericias ?? []), ...String(lf.periciasEscolha ?? '').split(/,| e /)].map((x) => slug(String(x).replace(/\(.*$/, '').replace(/^mais \d+ a sua escolha entre/, '').trim()));
  const listaLadino = entries.filter((e) => e.type === 'pericia' && nomes.includes(e.id)).map((e) => e.id);
  if (listaLadino.length < 15) report.avisos.push(`ladino: lista de perícias com ${listaLadino.length}`);
  SITUACOES.ladino.situacoes.push('especialista|Especialista (1 PM)|1|1', 'pessoaCerta|A Pessoa Certa para o Trabalho (5 PM)|1|20');
  SITUACOES.ladino.modifiers.push(
    ...nonAttack.map((id) => ({ target: `pericias.${id}`, op: 'add', value: 'bonusTreino', condition: `situacao.especialista > 0 and escolha.especialista_${id} > 0` })),
    ...listaLadino.map((id) => ({ target: `pericias.${id}`, op: 'add', value: '10', condition: 'situacao.pessoaCerta > 0' })),
  );
  // Audácia (bucaneiro): "pode gastar 2 PM para somar seu Carisma no teste. Você não pode usar esta habilidade em testes de ataque."
  SITUACOES.bucaneiro = {
    situacoes: ['audacia|Audácia|1|1'],
    modifiers: nonAttack.map((id) => ({ target: `pericias.${id}`, op: 'add', value: 'atributos.car', condition: 'situacao.audacia > 0' })),
  };
}
let situacoesAplicadas = 0;
for (const [id, s] of Object.entries(SITUACOES)) {
  const e = entries.find((x) => x.id === id);
  if (!e) { report.avisos.push(`situações: ${id} sem assunto`); continue; }
  e.mechanics = {
    ...(e.mechanics ?? {}),
    ...(s.situacoes.length ? { fields: { ...(e.mechanics?.fields ?? {}), situacoes: s.situacoes } } : {}),
    modifiers: [...(e.mechanics?.modifiers ?? []), ...s.modifiers.map((m) => ({ ...m, source: e.title }))],
  };
  situacoesAplicadas++;
}
for (const e of entries) {
  const extra = { ...(ESCOLHAS_PODER[e.id] ?? {}), ...(AUMENTO_ATRIBUTO.test(e.id) ? { aumentoAtributo: 1 } : {}) };
  if (Object.keys(extra).length) e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), ...extra } };
}
// Usos com PM: os das classes (USOS) e os poderes que dizem "pode gastar … N PM" (o primeiro custo do texto).
const textOf = (e) => (e.sections ?? []).map((x) => x.content).join('\n');
const usos = new Map(Object.entries(USOS));
let usosPoderes = 0;
for (const e of entries.filter((x) => x.type === 'poder')) {
  const m = /pode gastar (?:[^.;]{0,60}? e )?(\d+) PM/i.exec(textOf(e));
  if (!m) continue;
  const o = USOS_PODER[e.id] ?? {};
  usos.set(e.id, [...(usos.get(e.id) ?? []), `uso_${e.id.replace(/-/g, '_')}|${e.title}|${o.custo ?? m[1]}|0|${o.max ?? ''}|${o.rolagem ?? ''}|${o.cond ?? ''}|${o.efeito ?? ''}`.replace(/\|+$/, '')]);
  usosPoderes++;
}
for (const id of Object.keys(USOS_PODER)) if (!usos.has(id)) report.avisos.push(`USOS_PODER: ${id} sem uso gerado`);
report.usosPoderes = usosPoderes;
for (const [id, u] of usos) {
  const e = entries.find((x) => x.id === id);
  if (e) e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), usos: u } };
  else report.avisos.push(`usos: ${id} sem assunto`);
}
// Dano das magias: o primeiro "XdY pontos de dano (de tipo)" da descrição, antes dos aprimoramentos.
let danosMagia = 0;
for (const e of entries.filter((x) => x.type === 'magia')) {
  const txt = textOf(e).split('**Aprimoramentos')[0];
  const m = /(\d+d\d+(?:\s*\+\s*\d+)?)\s+pontos\s+de\s+dano(?:\s+de\s+([a-zçáãâéêíóõú]+))?/i.exec(txt);
  if (!m) continue;
  const t = m[2] ? slug(m[2]).replace(/-/g, '') : '';
  const tipo = ['acido', 'eletricidade', 'fogo', 'frio', 'luz', 'trevas', 'essencia', 'psiquico', 'impacto', 'corte', 'perfuracao'].includes(t) ? t : '';
  e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), danoMagia: `${m[1].replace(/\s/g, '')}|${tipo}` } };
  danosMagia++;
}
report.danosMagia = danosMagia;
for (const [id, f] of Object.entries(CAMPOS)) {
  const e = entries.find((x) => x.id === id);
  if (e) e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), ...f } };
  else report.avisos.push(`campos: ${id} sem assunto`);
}
for (const [id, f] of Object.entries(ESCOLHAS_RACA)) {
  const e = entries.find((x) => x.id === id);
  if (e) e.mechanics = { ...(e.mechanics ?? {}), fields: { ...(e.mechanics?.fields ?? {}), ...f } };
  else report.avisos.push(`escolhas: raça ${id} não encontrada`);
}
if (efeitosAplicados !== Object.keys(EFEITOS).length) report.avisos.push(`efeitos: ${Object.keys(EFEITOS).length - efeitosAplicados} id(s) sem assunto`);

const rules = {
  formulas: {
    meioNivel: 'floor(nivel / 2)',
    pontosAtributos: '10',
    bonusTreino: 'if(nivel >= 15, 6, if(nivel >= 7, 4, 2))',
    defesa: '10 + if(equipamento.armaduraPesada, 0, atributos.des) + equipamento.armadura + equipamento.escudo',
    pvMax: 'classe.pvIniciais + classe.pvSubsequentes',
    pmMax: 'classe.pmTotal',
    deslocamento: 'raca.deslocamento',
    carga: 'if(atributos.for >= 0, 10 + 2 * atributos.for, 10 + atributos.for)',
    valorPericia: 'meioNivel + pericia.atributo + if(pericia.treinada, bonusTreino, 0) + if(pericia.armadura, equipamento.penalidade, 0) + pericia.outros',
    bonusAtaque: 'if(arma.distancia, pericias.pontaria, pericias.luta)',
    // Arremesso soma Força; disparo não soma atributo (exceto a funda: "você aplica sua Força").
    bonusDano: 'if(arma.disparo and not(arma.forcaNoDano), 0, atributos.for)',
    // Origens: "Você escolhe dois benefícios da lista".
    beneficiosOrigem: '2',
    // "A CD ... é 10 + metade do nível do personagem + seu valor num atributo" (Regras do Jogo).
    cdEfeito: '10 + floor(nivel / 2) + efeito.atributo',
    // Manobras de combate: teste de Luta (oposto); o tamanho entra pelo alvo "manobra".
    bonusManobra: 'pericias.luta',
    custoMagia: 'if(magia.circulo <= 1, 1, if(magia.circulo == 2, 3, if(magia.circulo == 3, 6, if(magia.circulo == 4, 10, 15))))',
  },
  tables,
  resources: [
    { id: 'pv', name: 'Pontos de Vida', max: 'pvMax' },
    { id: 'pm', name: 'Pontos de Mana', max: 'pmMax' },
  ],
};

const pkg = {
  format: 'mimir.package',
  formatVersion: 1,
  id: 'tormenta20-basico',
  name: 'Tormenta20 — Jogo do Ano (Básico)',
  system: 'tormenta20',
  version: '1.16.0',
  origin: 'official',
  description:
    'Livro Básico de Tormenta20 (Jogo do Ano), capítulos 1 a 9, convertido do compêndio pessoal em Markdown. Uso pessoal. Inclui as fórmulas da ficha (Defesa, PV, PM, carga, perícias, ataques, CD e custo de magias) e as tabelas do livro.',
  sources: [{ id: SOURCE, title: 'Tormenta20 — Jogo do Ano', abbreviation: 'JdA', publisher: 'Jambô Editora' }],
  categories,
  entries,
  rules,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(pkg));
const byType = {};
for (const e of entries) byType[e.type] = (byType[e.type] ?? 0) + 1;
console.log(JSON.stringify({ arquivo: OUT, bytes: Buffer.byteLength(JSON.stringify(pkg)), assuntos: entries.length, porTipo: byType, notas: seen.size, avisos: report.avisos }, null, 1));
