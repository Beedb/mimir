/**
 * Fichas de Daggerheart.
 *
 * Os números vêm do pacote: campos da classe (Evasão e PV iniciais), tabelas de
 * armas e armaduras e as fórmulas de `rules.formulas` (Proficiência, limiares,
 * máximos de recursos). Sem pacote, os valores não são calculados.
 */
import type { CharacterRecord } from '@/core/characters/types';
import { findContent, findTable, parseNumber, type SystemRules } from '@/core/characters/systemRules';
import { computeDerived, worstState, type EvalContext, type Modifier } from '@/core/rules-engine';
import type { Entry } from '@/core/packages/schema';
import { normalizeSearch } from '@/shared/utilities/ids';
import type { AttributeDef, CharacterSupport, ComputedSheet, SheetAttack, SheetIssue } from '../types';
import { abilityBonus, parseThresholds } from './equipment';
import { domainCardState, HAND_MAX } from './cards';

export const DH_ATTRS: AttributeDef[] = [
  { id: 'agi', label: 'Agilidade', abbr: 'AGI' },
  { id: 'for', label: 'Força', abbr: 'FOR' },
  { id: 'acu', label: 'Acuidade', abbr: 'ACU' },
  { id: 'ins', label: 'Instinto', abbr: 'INS' },
  { id: 'pre', label: 'Presença', abbr: 'PRE' },
  { id: 'con', label: 'Conhecimento', abbr: 'CON' },
];

const LABELS: Record<string, string> = { pv: 'Pontos de Vida', fadiga: 'Pontos de Fadiga', esperanca: 'Esperança', armadura: 'Pontos de Armadura' };

type Fields = Record<string, string | number | boolean | string[]>;
const fieldsOf = (e: Entry | undefined): Fields => (e?.mechanics?.fields ?? {}) as Fields;
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? [v] : []);

export function dhAttributeId(name: string): string | undefined {
  const n = normalizeSearch(name.trim());
  return n ? DH_ATTRS.find((a) => normalizeSearch(a.label) === n)?.id : undefined;
}

/** "–1 em Agilidade", "+1 em Presença" na habilidade de um item. */
function attributeEffects(text: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const t = String(text ?? '').replace(/[–−]/g, '-');
  for (const m of t.matchAll(/([+-]\s*\d+)\s+(?:em|na|no)\s+([\p{L}]+)/gu)) {
    const id = dhAttributeId(m[2]!);
    if (id) out[id] = (out[id] ?? 0) + Number(m[1]!.replace(/\s/g, ''));
  }
  return out;
}

/** Distribuição de modificadores de atributo da criação (tabela "distribuicao-atributos" do pacote). */
export function attributeArray(rules: SystemRules): number[] | null {
  const t = findTable(rules, 'distribuicao-atributos');
  if (!t) return null;
  const nums = t.rows.map((r) => parseNumber(r.cells[0]));
  return nums.length && nums.every(Number.isFinite) ? nums : null;
}

/** Domínios da classe (campo do pacote). */
export function classDomains(entry: Entry | undefined): string[] {
  return list(fieldsOf(entry).dominios);
}

/** Subclasses: subtítulos da seção "Subclasses de …" da classe. */
export function subclassesOf(entry: Entry | undefined): string[] {
  const sec = entry?.sections?.find((s) => normalizeSearch(s.title).startsWith('subclasses'));
  return (sec?.sections ?? []).map((s) => s.title);
}

/** Habilidades de ancestralidade, na ordem do livro: "**Nome:** texto" na seção "Habilidades de Ancestralidade". */
export function ancestryFeatures(entry: Entry | undefined): { name: string; text: string }[] {
  const sec = entry?.sections?.find((s) => normalizeSearch(s.title).startsWith('habilidades de ancestralidade'));
  const out: { name: string; text: string }[] = [];
  for (const block of (sec?.content ?? '').split(/\n\s*\n/)) {
    const m = block.trim().match(/^\*\*(.+?):?\*\*:?\s*([\s\S]*)$/);
    if (m) out.push({ name: m[1]!.replace(/:$/, '').trim(), text: m[2]!.trim() });
    else if (out.length && block.trim()) out[out.length - 1]!.text += `\n\n${block.trim()}`;
  }
  return out;
}

export interface DhSubclass {
  name: string;
  /** Texto de abertura da subclasse (lema e atributo de conjuração). */
  intro: string;
  /** Habilidades fundamentais: as que o personagem recebe ao escolher a subclasse. */
  foundation: { title: string; content: string }[];
  /** Especialização e maestria: chegam com os avanços de nível. */
  later: { title: string; content: string }[];
}

/** Subclasses com o texto de cada uma, para a prévia no criador. */
export function subclassDetails(entry: Entry | undefined): DhSubclass[] {
  const sec = entry?.sections?.find((s) => normalizeSearch(s.title).startsWith('subclasses'));
  return (sec?.sections ?? []).map((s) => {
    const parts = (s.sections ?? []).map((x) => ({ title: x.title, content: x.content ?? '' }));
    const isFoundation = (t: string) => normalizeSearch(t).includes('fundamenta');
    return {
      name: s.title,
      intro: s.content ?? '',
      foundation: parts.filter((x) => isFoundation(x.title)),
      later: parts.filter((x) => !isFoundation(x.title)),
    };
  });
}

/**
 * Atributo de conjuração da subclasse: o campo da subclasse ou, no guia da classe, a linha
 * "**Atributo de conjuração:** X" da subclasse escolhida.
 */
export function spellcastAttribute(entry: Entry | undefined, subclass: string): string | undefined {
  const field = fieldsOf(entry).atributoConjuracao;
  if (field) return dhAttributeId(String(field));
  const sub = subclassDetails(entry).find((x) => normalizeSearch(x.name) === normalizeSearch(subclass));
  const m = sub?.intro.match(/Atributo de conjura[çc][ãa]o:?\**:?\s*([^\n.;]+)/i);
  return m ? dhAttributeId(m[1]!.replace(/\*/g, '').trim()) : undefined;
}

/**
 * Perguntas de origem e de vínculo da classe: listas sob "**Perguntas de Origem**" e
 * "**Vínculos**" (callouts do guia da classe), em qualquer seção do assunto.
 */
export function classQuestions(entry: Entry | undefined): { origem: string[]; vinculos: string[] } {
  const out = { origem: [] as string[], vinculos: [] as string[] };
  const walk = (secs: Entry['sections'] | undefined) => {
    for (const sec of secs ?? []) {
      let into: string[] | null = null;
      for (const raw of (sec.content ?? '').split('\n')) {
        const line = raw.replace(/^\s*>\s?/, '').trim();
        const h = line.match(/^\*\*(.+?)\*\*$/);
        if (h) {
          const k = normalizeSearch(h[1]!);
          into = k.startsWith('perguntas de origem') ? out.origem : k.startsWith('vinculos') ? out.vinculos : null;
          continue;
        }
        if (!raw.trim()) into = null;
        const q = line.match(/^[-•]\s+(.+)$/);
        if (into && q) into.push(q[1]!);
      }
      walk(sec.sections);
    }
  };
  walk(entry?.sections);
  return out;
}

/** Cartas de domínio (assuntos do tipo carta-dominio) dos domínios dados, do nível 1 até o nível dado. */
export function domainCards<T extends { type: string; data: Entry }>(contents: T[], domains: string[], maxLevel: number): T[] {
  const want = new Set(domains.map(normalizeSearch));
  return contents.filter((c) => {
    if (c.type !== 'carta-dominio') return false;
    const f = fieldsOf(c.data);
    return want.has(normalizeSearch(String(f.dominio ?? ''))) && Number(f.nivel) >= 1 && Number(f.nivel) <= maxLevel;
  });
}

/** "Um livro de romance ou uma carta que nunca foi aberta" → as opções. */
export function classItemOptions(entry: Entry | undefined): string[] {
  const t = String(fieldsOf(entry).itensDeClasse ?? '').trim();
  return t ? t.split(/\s+ou\s+/i).map((x) => x.trim()).filter(Boolean) : [];
}

export function computeDhSheet(c: CharacterRecord, rules: SystemRules, missing: 'error' | 'zero' = 'zero'): ComputedSheet {
  const issues: SheetIssue[] = [];
  const formulas = rules.formulas;
  const level = Math.max(1, c.classes.reduce((s, cl) => s + cl.levels, 0) || c.level || 1);

  // Equipamento vestido/empunhado.
  let limiarMaior = 0;
  let limiarGrave = 0;
  let armaduraBase = 0;
  let evasaoItens = 0;
  let hasArmor = false;
  const itemAttr: Record<string, number> = {};
  for (const it of c.inventory) {
    if (!it.equipped) continue;
    const f = it.fields ?? {};
    if (it.kind === 'armadura') {
      const th = parseThresholds(f.limiares);
      if (th) {
        hasArmor = true;
        limiarMaior += th[0];
        limiarGrave += th[1];
      }
      armaduraBase += Number(f.pontuacaoArmadura) || 0;
    }
    if (it.kind === 'arma' || it.kind === 'armadura') {
      evasaoItens += abilityBonus(f.caracteristica, 'evasao');
      if (it.kind === 'arma') armaduraBase += abilityBonus(f.caracteristica, 'armadura');
      for (const [k, v] of Object.entries(attributeEffects(f.caracteristica))) itemAttr[k] = (itemAttr[k] ?? 0) + v;
    }
  }

  // Cartas de domínio: mão, reserva e efeitos (a condição de PF usa o recurso guardado; sem registro, está livre).
  const cards = domainCardState(c, rules, hasArmor, c.resources.fadiga ? c.resources.fadiga.current : 1);
  issues.push(...cards.issues);

  const attributes = DH_ATTRS.map((a) => {
    const base = c.baseAttributes[a.id] ?? 0;
    const bonus = (c.attributeBonuses[a.id] ?? 0) + (itemAttr[a.id] ?? 0) + (cards.attributes[a.id] ?? 0);
    return { id: a.id, label: a.label, abbr: a.abbr, base, bonus, total: base + bonus };
  });
  const atributos = Object.fromEntries(attributes.map((a) => [a.id, a.total]));

  const classEntry = c.classes[0] ? findContent(rules, c.classes[0].uid)?.data : undefined;
  const cf = fieldsOf(classEntry);
  if (c.classes[0] && !classEntry) issues.push({ id: `classe-ausente:${c.classes[0].uid}`, state: 'warning', message: `A classe "${c.classes[0].name}" não está em nenhum pacote ativo.` });

  const context: EvalContext = {
    nivel: level,
    atributos,
    classe: { evasao: Number(cf.evasaoInicial) || 0, pv: Number(cf.pvIniciais) || 0 },
    equipamento: { limiarMaior, limiarGrave, armadura: armaduraBase, evasao: evasaoItens, temArmadura: hasArmor },
  };

  const modifiers: Modifier[] = c.modifiers.map((m) => ({ target: m.target, op: m.op, value: m.value, condition: m.condition, source: m.source || 'Personalizado' }));
  modifiers.push(...cards.derived);
  // Testes de conjuração: atributo de conjuração da subclasse mais os bônus das cartas.
  const castAttr = c.subclass ? spellcastAttribute(findContent(rules, c.subclass.uid)?.data, c.subclass.name) : undefined;
  if (castAttr) modifiers.push({ target: 'conjuracao', op: 'add', value: String(atributos[castAttr] ?? 0), source: `Atributo de conjuração (${DH_ATTRS.find((a) => a.id === castAttr)!.label})` }, ...cards.conjuracao);
  const derived = computeDerived({ context, formulas, modifiers: modifiers.filter((m) => m.target !== 'ataque' && m.target !== 'dano'), overrides: c.overrides });
  for (const e of derived.errors) issues.push({ id: `formula:${e.key}`, state: 'warning', message: `Fórmula "${e.key}": ${e.message}` });
  const ctx: EvalContext = { ...context, ...derived.values };

  // Ataques: teste = atributo da arma; dano = Proficiência × dado da arma.
  const prof = (Number.isFinite(derived.values.proficiencia) ? derived.values.proficiencia! : 1) + cards.proficienciaDano;
  const attacks: SheetAttack[] = c.inventory
    .filter((it) => it.kind === 'arma' && it.equipped)
    .map((it) => {
      const f = it.fields ?? {};
      const attr = dhAttributeId(String(f.atributo ?? ''));
      const dano = String(f.dano ?? '');
      const m = dano.match(/^(\d*)d(\d+)([+-]\d+)?\s*(.*)$/i);
      const flat = (m?.[3] ? Number(m[3]) : 0) + cards.dano;
      const damage = m ? `${prof * (Number(m[1]) || 1)}d${m[2]}${flat ? (flat > 0 ? `+${flat}` : flat) : ''}` : dano;
      return {
        itemId: it.id,
        name: it.name,
        attack: (attr ? atributos[attr]! : 0) + cards.ataque,
        damage,
        range: String(f.alcance ?? '') || undefined,
        damageType: m?.[4] || undefined,
      };
    });

  const resources = rules.resources.map((r) => {
    const max = r.max ? (derived.values[r.max] ?? 0) : 0;
    const st = c.resources[r.id];
    return { id: r.id, label: LABELS[r.id] ?? r.name, max, current: st ? st.current : max, temp: st?.temp ?? 0 };
  });

  if (c.kind === 'character') {
    if (!c.classes.length) issues.push({ id: 'sem-classe', state: 'warning', message: 'Nenhuma classe escolhida.' });
    if (!c.subclass) issues.push({ id: 'sem-subclasse', state: 'warning', message: 'Nenhuma subclasse escolhida.' });
    if (!c.race) issues.push({ id: 'sem-ancestralidade', state: 'warning', message: 'Nenhuma ancestralidade escolhida.' });
    if (!c.origin) issues.push({ id: 'sem-comunidade', state: 'warning', message: 'Nenhuma comunidade escolhida.' });
    if (!hasArmor && formulas.limiarMaior) issues.push({ id: 'sem-armadura', state: 'warning', message: 'Nenhuma armadura equipada: os limiares mostram só o nível.' });
    const arr = attributeArray(rules);
    if (arr && c.attributeMethod === 'pontos') {
      const got = DH_ATTRS.map((a) => c.baseAttributes[a.id] ?? 0).sort((x, y) => y - x);
      const want = [...arr].sort((x, y) => y - x);
      if (got.join() !== want.join()) issues.push({ id: 'distribuicao-atributos', state: 'invalid', message: `Os atributos devem usar a distribuição ${arr.map((n) => (n >= 0 ? `+${n}` : `–${-n}`)).join(', ')}.` });
    }
    const pvCap = Number(formulas.pvLimite);
    const pv = resources.find((r) => r.id === 'pv');
    if (pv && Number.isFinite(pvCap) && pv.max > pvCap) issues.push({ id: 'pv-limite', state: 'invalid', message: `PV máximos ${pv.max}; o limite é ${pvCap}.` });
    const pfCap = Number(formulas.fadigaLimite);
    const pf = resources.find((r) => r.id === 'fadiga');
    if (pf && Number.isFinite(pfCap) && pf.max > pfCap) issues.push({ id: 'fadiga-limite', state: 'invalid', message: `PF máximos ${pf.max}; o limite é ${pfCap}.` });
  }
  const waived = new Set(c.exceptions);
  const finalIssues = issues.map((i) => (waived.has(i.id) ? { ...i, state: 'warning' as const, waived: true } : i));
  void missing;

  return {
    attributes,
    derived,
    resources,
    skills: [],
    attacks,
    spells: [],
    classFeatures: [],
    load: { used: 0, max: null },
    issues: finalIssues,
    state: worstState(finalIssues.map((i) => i.state)),
    ...(cards.situations.length ? { situations: cards.situations } : {}),
    ...(cards.cards.length ? { domainCards: { hand: cards.hand, handMax: HAND_MAX, cards: cards.cards } } : {}),
    context: ctx,
    levelByXp: null,
    nextLevelXp: null,
  };
}

export const daggerheartCharacter: CharacterSupport = {
  defaultAttributeValue: 0,
  pointBuy: () => null,
  raceBonuses: () => ({ fixed: {} }),
  classSkills: () => ({ fixed: [], alternatives: [], choose: 0, options: [] }),
  xpTable: () => null,
  startingMoney: () => null,
  originInfo: () => ({ items: [], benefits: [] }),
  deityPowers: () => [],
  raceAbilities: () => [],
  spellCircle: () => undefined,
  testDice: '2d12',
  labels: { race: 'Ancestralidade', origin: 'Comunidade', deity: null, subclass: 'Subclasse' },
  creator: 'daggerheart',
  levelUpHint:
    'Subir de nível segue “Subindo de Nível”: conquistas do patamar, duas opções de avanço marcadas como no guia de classe e uma carta de domínio nova.',
  computeSheet(c, rules, opts = {}) {
    return computeDhSheet(c, rules, opts.missing ?? 'zero');
  },
};
