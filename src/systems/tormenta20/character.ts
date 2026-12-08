/**
 * Fichas de Tormenta20.
 *
 * Interpreta os campos estruturados dos assuntos (raça, classe, perícia, arma…)
 * e as fórmulas/tabelas do pacote. Nenhum número de regra fica aqui: sem pacote,
 * os valores simplesmente não são calculados.
 */
import type { CharacterRecord } from '@/core/characters/types';
import { finalSpellCost } from '@/systems/spellCost';
import { stepRange } from './targeting';
import { findContent, findTable, parseNumber, type SystemRules } from '@/core/characters/systemRules';
import { computeDerived, evaluate, worstState, type EvalContext, type Modifier } from '@/core/rules-engine';
import type { Entry } from '@/core/packages/schema';
import { normalizeSearch } from '@/shared/utilities/ids';
import type {
  AttributeDef,
  CharacterSupport,
  ClassFeature,
  ClassSkillInfo,
  ComputedSheet,
  RaceBonusInfo,
  SheetAttack,
  SheetDcs,
  SheetIssue,
  SheetChoice,
  SheetUse,
  SheetDamage,
  SheetResistance,
  SheetSkill,
  SheetSituation,
  SheetSpell,
  SheetStrike,
} from '../types';

/** Fórmulas avaliadas por item (perícia, arma, magia) — fora do cálculo global. */
const PER_ITEM = new Set(['valorPericia', 'bonusAtaque', 'bonusDano', 'custoMagia', 'cdEfeito', 'bonusManobra']);

/** Rótulos das resistências específicas (alvo "resistencias.<chave>"). */
const RESIST_LABELS: Record<string, string> = {
  medo: 'Medo',
  mental: 'Efeitos mentais',
  veneno: 'Veneno',
  magia: 'Magia',
  magiaDivina: 'Magia divina',
  tormenta: 'Tormenta e lefeu',
  armadilhas: 'Armadilhas',
  danoPsiquico: 'Dano psíquico',
  doenca: 'Doenças',
  rd: 'Redução de dano',
  rdAcido: 'RD a ácido',
  rdEletricidade: 'RD a eletricidade',
  rdFogo: 'RD a fogo',
  rdFrio: 'RD a frio',
  imuneAcido: 'Imune a ácido',
  imuneEletricidade: 'Imune a eletricidade',
  imuneFogo: 'Imune a fogo',
  imuneFrio: 'Imune a frio',
};

/** Deslocamentos especiais (alvo "deslocamentos.<tipo>", em metros). */
const MOVE_LABELS: Record<string, string> = { pairar: 'Pairar (1,5m do chão)', voo: 'Voo', natacao: 'Natação', escalada: 'Escalada', escavacao: 'Escavação' };

const NUMBER_WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };

type Fields = Record<string, string | number | boolean | string[]>;
const fieldsOf = (e: Entry | undefined): Fields => (e?.mechanics?.fields ?? {}) as Fields;
const str = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? [v] : []);

export function attributeIdFromName(attrs: AttributeDef[], name: string): string | undefined {
  const n = normalizeSearch(name.trim());
  if (!n) return undefined;
  return attrs.find((a) => normalizeSearch(a.label) === n || normalizeSearch(a.abbr) === n || normalizeSearch(a.label).startsWith(n))?.id;
}

/** "Constituição +2, Sabedoria +1, Destreza –1" → { con: 2, sab: 1, des: -1 }. */
function parseFixedBonuses(attrs: AttributeDef[], text: string): Record<string, number> {
  const out: Record<string, number> = {};
  const re = /([\p{L}]+)\s*([+\-–−]\s*\d+)/gu;
  for (const m of text.matchAll(re)) {
    const id = attributeIdFromName(attrs, m[1]!);
    if (id) out[id] = (out[id] ?? 0) + parseNumber(m[2]!.replace(/\s/g, ''));
  }
  return out;
}

export function parseRaceBonuses(attrs: AttributeDef[], text: string): RaceBonusInfo {
  const t = text.trim();
  if (!t) return { fixed: {} };
  // Variantes separadas por ";" com rótulo entre parênteses.
  const parts = t.split(';').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => /\(([^)]+)\)\s*$/.test(p))) {
    return {
      fixed: {},
      variants: parts.map((p) => {
        const label = /\(([^)]+)\)\s*$/.exec(p)![1]!.trim();
        return { label, fixed: parseFixedBonuses(attrs, p.replace(/\([^)]*\)\s*$/, '')) };
      }),
    };
  }
  const free = /([+\-–−]\s*\d+)\s+em\s+([\p{L}\d]+)\s+atributos?(?:\s+diferentes)?(?:\s*\(exceto\s+([^)]+)\))?/iu.exec(t);
  let rest = t;
  let freeInfo: RaceBonusInfo['free'];
  if (free) {
    const word = normalizeSearch(free[2]!);
    const count = NUMBER_WORDS[word] ?? (Number(word) || 1);
    const exclude = (free[3] ?? '')
      .split(/,|\be\b/)
      .map((x) => attributeIdFromName(attrs, x))
      .filter((x): x is string => !!x);
    freeInfo = { count, amount: parseNumber(free[1]!.replace(/\s/g, '')), exclude };
    rest = t.replace(free[0], '');
  }
  return { fixed: parseFixedBonuses(attrs, rest), free: freeInfo };
}

/** Encontra a perícia do pacote pelo nome escrito no texto da classe ("Luta (For)"). */
function skillIdByName(rules: SystemRules, name: string): string | undefined {
  const n = normalizeSearch(name.replace(/\([^)]*\)/g, '').trim());
  if (!n) return undefined;
  return rules.contents.find((c) => c.type === 'pericia' && normalizeSearch(c.title) === n)?.entryId;
}

export function parseClassSkills(entry: Entry | undefined, rules: SystemRules): ClassSkillInfo {
  const f = fieldsOf(entry);
  const fixed: string[] = [];
  const alternatives: string[][] = [];
  for (const item of list(f.pericias)) {
    const ids = item
      .split(/\bou\b/)
      .map((p) => skillIdByName(rules, p))
      .filter((x): x is string => !!x);
    if (ids.length > 1) alternatives.push(ids);
    else if (ids.length === 1) fixed.push(ids[0]!);
  }
  const text = str(f.periciasEscolha);
  const countMatch = /(\d+|um|uma|duas|dois|tr[eê]s|quatro|cinco|seis|sete|oito)\s+(?:a\s+sua\s+escolha|à\s+sua\s+escolha)/i.exec(text);
  let choose = 0;
  if (countMatch) {
    const w = normalizeSearch(countMatch[1]!);
    choose = Number(w) || NUMBER_WORDS[w] || ({ sete: 7, oito: 8 } as Record<string, number>)[w] || 0;
  }
  const after = text.replace(/^.*?entre\s+/i, '');
  const options = after
    .split(/,|\se\s/)
    .map((p) => skillIdByName(rules, p))
    .filter((x): x is string => !!x);
  return { fixed, alternatives, choose, options: [...new Set(options)] };
}

function circleOf(entry: Entry | undefined): number | undefined {
  const c = parseNumber(str(fieldsOf(entry).circulo));
  return Number.isFinite(c) ? c : undefined;
}

function numericRows(rules: SystemRules, tableId: string, col: number): number[] | null {
  const t = findTable(rules, tableId);
  if (!t) return null;
  const vals = t.rows.map((r) => parseNumber(r.cells[col]));
  return vals.every((v) => Number.isFinite(v)) ? vals : null;
}

const T20_ATTRS: AttributeDef[] = [
  { id: 'for', label: 'Força', abbr: 'FOR' },
  { id: 'des', label: 'Destreza', abbr: 'DES' },
  { id: 'con', label: 'Constituição', abbr: 'CON' },
  { id: 'int', label: 'Inteligência', abbr: 'INT' },
  { id: 'sab', label: 'Sabedoria', abbr: 'SAB' },
  { id: 'car', label: 'Carisma', abbr: 'CAR' },
];

export function createT20Support(attrs: AttributeDef[] = T20_ATTRS, resourceLabels: Record<string, string> = {}): CharacterSupport {
  const support: CharacterSupport = {
    defaultAttributeValue: 0,
    attributeRoll: '4d6kh3',
    spellResource: 'pm',

    rollToValue(rules, total) {
      const t = findTable(rules, 'tabela-1-1');
      if (!t) return undefined;
      for (const r of t.rows) {
        const value = parseNumber(r.cells[0]);
        const spec = (r.cells[2] ?? '').replace(/–|−/g, '-');
        const nums = (spec.match(/\d+/g) ?? []).map(Number);
        if (!nums.length || !Number.isFinite(value)) continue;
        if (/ou menos/i.test(spec) && total <= nums[0]!) return value;
        if (/ou mais/i.test(spec) && total >= nums[0]!) return value;
        if (nums.length === 2 && total >= nums[0]! && total <= nums[1]!) return value;
        if (nums.length === 1 && total === nums[0]) return value;
      }
      return undefined;
    },

    pointBuy(rules) {
      const t = findTable(rules, 'tabela-1-1');
      const budgetExpr = rules.formulas.pontosAtributos;
      if (!t || !budgetExpr) return null;
      const costs: Record<number, number> = {};
      for (const r of t.rows) {
        const v = parseNumber(r.cells[0]);
        const c = parseNumber(r.cells[1]);
        if (Number.isFinite(v) && Number.isFinite(c)) costs[v] = c;
      }
      const keys = Object.keys(costs).map(Number);
      if (!keys.length) return null;
      let budget: number;
      try {
        budget = Number(evaluate(budgetExpr, {}).value);
      } catch {
        return null;
      }
      return { budget, costs, min: Math.min(...keys), max: Math.max(...keys) };
    },

    raceBonuses(entry) {
      return parseRaceBonuses(attrs, str(fieldsOf(entry).atributos));
    },

    classSkills(entry, rules) {
      return parseClassSkills(entry, rules);
    },

    xpTable(rules) {
      return numericRows(rules, 'tabela-1-4', 1);
    },

    startingMoney(rules, level) {
      const t = findTable(rules, 'tabela-3-1');
      if (!t) return null;
      for (const r of t.rows) {
        for (let i = 0; i + 1 < r.cells.length; i += 2) {
          if (parseNumber(r.cells[i]) === level) {
            const v = (r.cells[i + 1] ?? '').trim();
            return /d\d/.test(v) ? v.replace(/\s/g, '') : String(parseNumber(v));
          }
        }
      }
      return null;
    },

    originInfo(entry) {
      const f = fieldsOf(entry);
      return { items: list(f.itens), benefits: list(f.beneficios), skills: list(f.beneficiosPericias), powers: list(f.beneficiosPoderes), ownPower: str(f.poderOrigem) || undefined };
    },

    raceSkillChoice(entry) {
      const f = fieldsOf(entry);
      const count = Number(f.periciasEscolha);
      if (!count) return null;
      return { count, amount: Number(f.bonusPericiasEscolha) || 0, source: raceChoiceSource(f, entry?.title) };
    },

    deityPowers(entry) {
      return list(fieldsOf(entry).poderesConcedidos);
    },

    raceAbilities(entry) {
      return list(fieldsOf(entry).habilidades);
    },

    spellCircle: circleOf,

    computeSheet(c, rules, opts = {}) {
      return computeT20Sheet(c, rules, attrs, resourceLabels, opts.missing ?? 'zero');
    },
  };
  return support;
}

function computeT20Sheet(
  c: CharacterRecord,
  rules: SystemRules,
  attrs: AttributeDef[],
  resourceLabels: Record<string, string>,
  missing: 'error' | 'zero',
): ComputedSheet {
  const issues: SheetIssue[] = [];
  const formulas = rules.formulas;
  const level = Math.max(1, c.classes.reduce((s, cl) => s + cl.levels, 0) || c.level || 1);

  // Atributos.
  const attributes = attrs.map((a) => {
    const base = c.baseAttributes[a.id] ?? 0;
    const bonus = c.attributeBonuses[a.id] ?? 0;
    return { id: a.id, label: a.label, abbr: a.abbr, base, bonus, total: base + bonus };
  });
  const atributos = Object.fromEntries(attributes.map((a) => [a.id, a.total]));

  const raceEntry = findContent(rules, c.race?.uid)?.data;
  const raceFields = fieldsOf(raceEntry);
  const safeEval = (expr: unknown, ctx: EvalContext, label: string): number => {
    if (expr === undefined || expr === null || expr === '') return 0;
    if (typeof expr === 'number') return expr;
    try {
      const v = evaluate(String(expr), ctx, { missing }).value;
      return typeof v === 'number' ? v : Number(v) || 0;
    } catch (e) {
      issues.push({ id: `formula:${label}`, state: 'warning', message: `Não foi possível calcular ${label}: ${(e as Error).message}` });
      return 0;
    }
  };

  // Níveis por classe (id da classe no pacote) e poderes possuídos (id com "_" no lugar de "-").
  const niveis = Object.fromEntries(c.classes.map((cl) => [cl.uid.slice(cl.uid.indexOf(':') + 1), cl.levels]));
  // Tudo o que o pacote declara começa em zero (poderes, situações, escolhas, marcas de magia), para que as condições
  // possam citar o que o personagem não tem mesmo com "variável ausente = erro".
  const declaredZero = { possui: {} as Record<string, number>, situacao: {} as Record<string, number>, escolha: {} as Record<string, number>, marca: {} as Record<string, number> };
  for (const x of rules.contents) {
    declaredZero.possui[x.entryId.replace(/-/g, '_')] = 0;
    const f = fieldsOf(x.data);
    for (const raw of list(f.situacoes)) declaredZero.situacao[raw.split('|')[0]!.trim()] = 0;
    for (const raw of list(f.marcasMagia)) declaredZero.marca[raw.split('|')[0]!.trim()] = 0;
    for (const raw of list(f.escolhasClasse)) {
      const [key = '', , opts = ''] = raw.split('|').map((y) => y.trim());
      const ids = opts === '@treinadas' ? rules.contents.filter((y) => y.type === 'pericia').map((y) => y.entryId) : opts.split(',').map((o) => o.split(':')[0]!.trim());
      for (const id of ids) if (id) declaredZero.escolha[`${key}_${id}`] = 0;
    }
  }
  const possui = c.abilities.reduce<Record<string, number>>((acc, a) => {
    const id = a.uid ? findContent(rules, a.uid)?.entryId : undefined;
    if (id) acc[id.replace(/-/g, '_')] = (acc[id.replace(/-/g, '_')] ?? 0) + 1;
    return acc;
  }, { ...declaredZero.possui });
  const classEntries: Entry[] = c.classes.map((cl) => findContent(rules, cl.uid)?.data).filter((e): e is Entry => !!e);
  // Equipamento vestido.
  let armadura = 0;
  let escudo = 0;
  let penalidade = 0;
  let armaduraPesada = false;
  for (const it of c.inventory) {
    if (!it.equipped || it.kind !== 'armadura') continue;
    const f = it.fields ?? {};
    const cat = normalizeSearch(str(f.categoria));
    const bonus = Number(f.bonusDefesa) || 0;
    if (cat.includes('escudo')) escudo += bonus;
    else {
      armadura += bonus;
      if (cat.includes('pesada')) armaduraPesada = true;
    }
    penalidade += Number(f.penalidade) || 0;
  }

  // Assuntos do personagem (raça, origem, divindade, classes com o nível nela, habilidades).
  const ownEntries: { e: Entry | undefined; source: string; classLevel?: number }[] = [
    { e: raceEntry, source: c.race?.name ?? 'Raça' },
    { e: findContent(rules, c.origin?.uid)?.data, source: c.origin?.name ?? 'Origem' },
    { e: findContent(rules, c.deity?.uid)?.data, source: c.deity?.name ?? 'Divindade' },
    ...c.classes.map((cl) => ({ e: findContent(rules, cl.uid)?.data, source: cl.name, classLevel: cl.levels })),
    ...[...new Set(c.abilities.map((a) => a.uid).filter((u): u is string => !!u))].map((uid) => ({ e: findContent(rules, uid)?.data, source: c.abilities.find((a) => a.uid === uid)!.name })),
  ];

  // Escolhas permanentes ("chave|Rótulo|op:Rótulo,…|nível mínimo na classe|condição|quantidade"): caminho do arcanista,
  // linhagem, Caminho do Cavaleiro… "@treinadas" oferece as perícias treinadas. Contexto: escolha.<chave>_<opção> = 1.
  const escolha: Record<string, number> = { ...declaredZero.escolha };
  const choices: SheetChoice[] = [];
  const skillTitles = new Map(rules.contents.filter((x) => x.type === 'pericia').map((x) => [x.entryId, x.title]));
  const choiceCtx = () => ({ nivel: level, atributos, niveis, possui, escolha });
  for (const { e, source, classLevel } of ownEntries) {
    for (const raw of list(fieldsOf(e).escolhasClasse)) {
      const [key = '', label = key, opts = '', minLevel = '0', cond = '', count = ''] = raw.split('|').map((x) => x.trim());
      if (!key || choices.some((x) => x.key === key)) continue;
      const options =
        opts === '@treinadas'
          ? Object.entries(c.skills)
              .filter(([, v]) => v.trained)
              .map(([id]) => ({ id, label: skillTitles.get(id) ?? id }))
          : opts
              .split(',')
              .map((o) => {
                const [id = '', l = id] = o.split(':').map((x) => x.trim());
                return { id, label: l };
              })
              .filter((o) => o.id);
      for (const o of options) escolha[`${key}_${o.id}`] ??= 0;
      if (classLevel !== undefined && classLevel < (Number(minLevel) || 0)) continue;
      if (cond && !safeEval(cond, choiceCtx(), `condição de ${label}`)) continue;
      const max = count ? Math.max(1, Math.floor(safeEval(count, choiceCtx(), `quantidade de ${label}`))) : 1;
      const value = (c.choices?.[key] ?? []).filter((v) => options.some((o) => o.id === v)).slice(0, max);
      for (const v of value) escolha[`${key}_${v}`] = 1;
      choices.push({ key, label, options, max, value, source });
    }
  }

  // Situações declaradas pelos assuntos do personagem ("chave|Rótulo|máximo|nível mínimo na classe|marcas|condição").
  const situations: SheetSituation[] = [];
  // Situações em que o equipamento desaparece (formas de animal): os ataques com armas somem.
  const unarmedSituations = new Set<string>();
  const declare = (e: Entry | undefined, source: string, classLevel?: number) => {
    for (const raw of list(fieldsOf(e).situacoes)) {
      const [key = '', label = key, maxExpr = '1', minLevel = '0', flags = '', cond = ''] = raw.split('|').map((x) => x.trim());
      if (!key || situations.some((s) => s.key === key)) continue;
      if (classLevel !== undefined && classLevel < (Number(minLevel) || 0)) continue;
      if (cond && !safeEval(cond, choiceCtx(), `condição de ${label}`)) continue;
      situations.push({ key, label, max: Number.NaN, value: 0, source, ...{ maxExpr } } as SheetSituation & { maxExpr: string });
      if (flags.split(',').includes('semArmas')) unarmedSituations.add(key);
    }
  };
  declare(raceEntry, c.race?.name ?? 'Raça');
  declare(findContent(rules, c.origin?.uid)?.data, c.origin?.name ?? 'Origem');
  declare(findContent(rules, c.deity?.uid)?.data, c.deity?.name ?? 'Divindade');
  for (const cl of c.classes) declare(findContent(rules, cl.uid)?.data, cl.name, cl.levels);
  for (const a of c.abilities) if (a.uid) declare(findContent(rules, a.uid)?.data, a.name);
  for (const it of c.inventory) if (it.equipped && it.uid) declare(findContent(rules, it.uid)?.data, it.name);
  for (const s of situations as (SheetSituation & { maxExpr: string })[]) {
    s.max = Math.max(1, Math.floor(safeEval(s.maxExpr, choiceCtx(), `máximo de ${s.label}`)) || 1);
    s.value = Math.max(0, Math.min(s.max, Math.floor(c.situations?.[s.key] ?? 0)));
    delete (s as Partial<typeof s>).maxExpr;
  }

  // Modificadores: assuntos do personagem + personalizados.
  const modifiers: Modifier[] = [];
  // Modificadores de uma arma equipada (ataque, dano, crítico) valem só para os ataques com ela.
  const scopeOf = new WeakMap<Modifier, string>();
  const addEntryMods = (e: Entry | undefined, source: string, itemId?: string) => {
    for (const m of e?.mechanics?.modifiers ?? []) {
      const mod = { ...m, source: m.source ?? source };
      if (itemId) scopeOf.set(mod, itemId);
      modifiers.push(mod);
    }
  };
  addEntryMods(raceEntry, c.race?.name ?? 'Raça');
  addEntryMods(findContent(rules, c.origin?.uid)?.data, c.origin?.name ?? 'Origem');
  addEntryMods(findContent(rules, c.deity?.uid)?.data, c.deity?.name ?? 'Divindade');
  classEntries.forEach((e) => addEntryMods(e, e.title));
  // Um poder repetido (ex.: dois Golpes Pessoais) não soma os mesmos modificadores duas vezes.
  for (const uid of new Set(c.abilities.map((a) => a.uid).filter((u): u is string => !!u))) addEntryMods(findContent(rules, uid)?.data, c.abilities.find((a) => a.uid === uid)!.name);
  for (const it of c.inventory) if (it.equipped && it.uid) addEntryMods(findContent(rules, it.uid)?.data, it.name, it.kind === 'arma' ? it.id : undefined);
  for (const m of c.modifiers) modifiers.push({ target: m.target, op: m.op, value: m.value, condition: m.condition, source: m.source || 'Personalizado' });

  // "pericias.*": vale para todos os testes de perícia.
  const allSkillIds = rules.contents.filter((x) => x.type === 'pericia').map((x) => x.entryId);
  for (const m of modifiers.splice(0).flatMap((m) => (m.target === 'pericias.*' ? allSkillIds.map((id) => ({ ...m, target: `pericias.${id}` })) : [m]))) modifiers.push(m);

  // Atributos alterados por efeitos (ex.: Forma Selvagem): alvo "atributos.<id>", antes de PV, PM e perícias.
  const attrCtx: EvalContext = { nivel: level, atributos: { ...atributos }, niveis, possui, escolha, situacao: { ...declaredZero.situacao, ...Object.fromEntries(situations.map((x) => [x.key, x.value])) } };
  for (const m of modifiers) {
    const id = m.target.startsWith('atributos.') ? m.target.slice('atributos.'.length) : '';
    const a = attributes.find((x) => x.id === id);
    if (!a || m.op !== 'add') continue;
    if (m.condition && !safeEval(m.condition, attrCtx, 'condição de modificador')) continue;
    const v = safeEval(m.value, attrCtx, `modificador de ${a.label}`);
    a.bonus += v;
    a.total += v;
    atributos[a.id] = a.total;
  }

  // Atributo-chave de cada classe (o escolhido na ficha, se for uma das opções da classe) e o valor dele: chave.<classe>.
  const keyAttributeOf = (classUid: string): { attr: string; options: string[] } | undefined => {
    const options = list(fieldsOf(findContent(rules, classUid)?.data).atributoChave)
      .map((n) => attributeIdFromName(attrs, n))
      .filter((x): x is string => !!x);
    if (!options.length) return undefined;
    // Atributo-chave definido por uma escolha ("caminho|bruxo:Inteligência,feiticeiro:Carisma").
    const [byKey = '', byOpts = ''] = str(fieldsOf(findContent(rules, classUid)?.data).atributoChaveEscolha).split('|');
    for (const o of byOpts.split(',')) {
      const [opt = '', name = ''] = o.split(':').map((x) => x.trim());
      const id = attributeIdFromName(attrs, name);
      if (opt && id && escolha[`${byKey.trim()}_${opt}`]) return { attr: id, options: [id] };
    }
    const chosen = c.keyAttributes?.[classUid];
    return { attr: chosen && options.includes(chosen) ? chosen : options[0]!, options: [...new Set(options)] };
  };
  const chave = Object.fromEntries(
    c.classes.flatMap((cl) => {
      const k = keyAttributeOf(cl.uid);
      return k ? [[cl.uid.slice(cl.uid.indexOf(':') + 1), atributos[k.attr] ?? 0]] : [];
    }),
  );

  // Classes: PV/PM por nível e características da progressão.
  const baseCtx: EvalContext = { nivel: level, atributos };
  let pvIniciais = 0;
  let pvSubsequentes = 0;
  let pmTotal = 0;
  let first = true;
  const classFeatures: ClassFeature[] = [];
  const proficiencies: string[] = [];
  const classSkillSet = new Set<string>();
  for (const cl of c.classes) {
    const entry = findContent(rules, cl.uid)?.data;
    if (!entry) {
      issues.push({ id: `classe-ausente:${cl.uid}`, state: 'warning', message: `A classe "${cl.name}" não está em nenhum pacote ativo.` });
      continue;
    }
    const f = fieldsOf(entry);
    for (let i = 0; i < cl.levels; i++) {
      if (first) {
        pvIniciais = safeEval(f.pvIniciais, baseCtx, `PV iniciais de ${cl.name}`);
        first = false;
      } else pvSubsequentes += Math.max(1, safeEval(f.pvPorNivel, baseCtx, `PV por nível de ${cl.name}`));
      pmTotal += safeEval(f.pmPorNivel, baseCtx, `PM por nível de ${cl.name}`);
    }
    for (const step of entry.mechanics?.progression ?? []) {
      if (step.level <= cl.levels && step.note) classFeatures.push({ className: cl.name, level: step.level, text: step.note });
    }
    proficiencies.push(...list(f.proficiencias));
    const info = parseClassSkills(entry, rules);
    for (const id of [...info.fixed, ...info.alternatives.flat(), ...info.options]) classSkillSet.add(id);
  }

  const context: EvalContext = {
    nivel: level,
    atributos,
    situacao: { ...declaredZero.situacao, ...Object.fromEntries(situations.map((s) => [s.key, s.value])) },
    classe: { pvIniciais, pvSubsequentes, pmTotal },
    raca: { deslocamento: Number(raceFields.deslocamento) || 0, variante: c.raceVariant ?? 0 },
    equipamento: { armadura, escudo, armaduraPesada, penalidade },
    // Níveis em cada classe, pela id da classe no pacote (ex.: niveis.arcanista).
    niveis,
    // Escolhas permanentes (ex.: escolha.linhagem_draconica).
    escolha,
    // Valor do atributo-chave de cada classe que lança magias (ex.: chave.arcanista).
    chave,
    // Quantidade de poderes por categoria do pacote (ex.: poderes da Tormenta escalam com isso).
    // Poderes possuídos, pela id do assunto com "_" no lugar de "-" (ex.: possui.poder_estilo_de_duas_armas).
    possui,
    poderes: {
      tormenta:
        c.abilities.filter((a) => a.uid && findContent(rules, a.uid)?.data.category === 'poderes-tormenta').length +
        // Bônus de perícia escolhidos que "contam como um poder da Tormenta" (ex.: Deformidade do lefou).
        (raceFields.escolhaContaComoTormenta ? new Set(c.modifiers.filter((m) => m.source === raceChoiceSource(raceFields, c.race?.name)).map((m) => m.target)).size : 0) +
        // Habilidades que "contam como um poder da Tormenta" (campo contaComoTormenta, ex.: heranças da Linhagem Rubra).
        ownEntries.reduce((sum, x) => sum + safeEval(fieldsOf(x.e).contaComoTormenta, choiceCtx(), 'poderes da Tormenta'), 0),
    },
  };


  const globalFormulas = Object.fromEntries(Object.entries(formulas).filter(([k]) => !PER_ITEM.has(k)));
  // Alvos avaliados fora do cálculo global: por arma (ataque, dano, crítico), resistências e CD de magias.
  const isAttackTarget = (t: string) => t === 'ataque' || t === 'dano' || t.startsWith('dano.') || t.startsWith('critico.') || t.startsWith('resistencias.') || t.startsWith('cdMagia') || t.startsWith('custoMagia') || t.startsWith('magia.') || t === 'evasao' || t === 'cdVeneno' || t === 'manobra' || t.startsWith('deslocamentos.') || t.startsWith('atributos.');
  const globalMods = modifiers.filter((m) => !m.target.startsWith('pericias.') && !isAttackTarget(m.target));
  const globalOverrides = Object.fromEntries(Object.entries(c.overrides).filter(([k]) => !k.startsWith('pericias.')));
  const derived = computeDerived({ context, formulas: globalFormulas, modifiers: globalMods, overrides: globalOverrides, missing });
  for (const e of derived.errors) issues.push({ id: `formula:${e.key}`, state: 'warning', message: `Fórmula "${e.key}": ${e.message}` });
  const ctx: EvalContext = { ...context, ...derived.values };

  // Perícias.
  const skillEntries = rules.contents.filter((x) => x.type === 'pericia');
  // Perícias treinadas por habilidades (campo periciasTreinadas "id|condição", ex.: Linhagem Feérica → Enganação).
  const trainedBy = new Set<string>();
  for (const { e } of ownEntries)
    for (const raw of list(fieldsOf(e).periciasTreinadas)) {
      const [id = '', cond = ''] = raw.split('|').map((x) => x.trim());
      if (id && (!cond || safeEval(cond, ctx, `perícia treinada ${id}`))) trainedBy.add(id);
    }
  const baseSkills = skillEntries.map((se) => {
    const f = fieldsOf(se.data);
    const attr = attributeIdFromName(attrs, str(f.atributo)) ?? '';
    const own = c.skills[se.entryId];
    const trained = !!own?.trained || trainedBy.has(se.entryId);
    const other = own?.other ?? 0;
    const pctx = { ...ctx, pericia: { atributo: atributos[attr] ?? 0, treinada: trained, armadura: !!f.penalidadeArmadura, outros: other } };
    const total = formulas.valorPericia ? safeEval(formulas.valorPericia, pctx, `perícia ${se.title}`) : NaN;
    return {
      id: se.entryId,
      uid: se.uid,
      name: se.title,
      attribute: attrs.find((a) => a.id === attr)?.abbr ?? '—',
      trained,
      other,
      total,
      onlyTrained: !!f.somenteTreinada,
      armorPenalty: !!f.penalidadeArmadura,
      classSkill: classSkillSet.has(se.entryId),
    } satisfies SheetSkill;
  });
  // Modificadores e sobrescritas em perícias (alvo "pericias.<id>").
  const skillPass = computeDerived({
    context: ctx,
    formulas: Object.fromEntries(baseSkills.filter((s) => Number.isFinite(s.total)).map((s) => [`pericias.${s.id}`, String(s.total)])),
    modifiers: modifiers.filter((m) => m.target.startsWith('pericias.')).map((m) => ({ ...m, value: m.value, condition: m.condition })),
    overrides: Object.fromEntries(Object.entries(c.overrides).filter(([k]) => k.startsWith('pericias.'))),
    missing,
  });
  for (const e of skillPass.errors) issues.push({ id: `formula:${e.key}`, state: 'warning', message: `Perícia "${e.key}": ${e.message}` });
  const skills = baseSkills.map((s) => ({ ...s, total: skillPass.values[`pericias.${s.id}`] ?? s.total }));
  for (const [k, b] of Object.entries(skillPass.breakdown)) derived.breakdown[k] = b;
  const pericias = Object.fromEntries(skills.map((s) => [s.id, Number.isFinite(s.total) ? s.total : 0]));
  const fullCtx: EvalContext = { ...ctx, pericias };

  // Ataques: avaliados por linha (a condição pode usar arma.*, situacao.* e golpe.*).
  const applies = (m: Modifier, ctx2: EvalContext) => !m.condition || Boolean(safeEval(m.condition, ctx2, 'condição de modificador'));
  const inScope = (m: Modifier, scope?: string) => !scopeOf.has(m) || scopeOf.get(m) === scope;
  const sumFor = (target: string, ctx2: EvalContext, scope?: string) =>
    modifiers.filter((m) => m.target === target && m.op === 'add' && inScope(m, scope) && applies(m, ctx2)).reduce((s, m) => s + safeEval(m.value, ctx2, `modificador de ${target}`), 0);
  const diceFor = (ctx2: EvalContext, scope?: string) => {
    const bySides = new Map<string, number>();
    for (const m of modifiers) {
      const d = m.target.match(/^dano\.d(\d+)$/);
      if (!d || m.op !== 'add' || !inScope(m, scope) || !applies(m, ctx2)) continue;
      bySides.set(d[1]!, (bySides.get(d[1]!) ?? 0) + safeEval(m.value, ctx2, 'dados extras de dano'));
    }
    return [...bySides].filter(([, n]) => n > 0).map(([sides, n]) => `+${n}d${sides}`).join('');
  };
  const damageTable = findTable(rules, 'tabela-3-2');
  // Golpe Pessoal: os efeitos escolhidos entram como golpe.<chave>; fora do golpe ficam zerados.
  const strikeAbilities = c.abilities
    .map((a) => ({ a, e: a.uid ? findContent(rules, a.uid)?.data : undefined }))
    .filter((x) => list(fieldsOf(x.e).efeitosGolpe).length > 0);
  const golpeZero = Object.fromEntries(strikeAbilities.flatMap((x) => list(fieldsOf(x.e).efeitosGolpe).map((r) => [r.split('|')[0]!.trim(), 0])));

  interface AttackSpec {
    id: string;
    scope?: string;
    name: string;
    dano: string;
    critico: string;
    alcance?: string;
    tipo?: string;
    arma: Record<string, boolean>;
    golpe?: Record<string, number>;
  }
  // Campos verdadeiro/falso das armas do pacote (funda, adaptavel…) começam falsos em todo ataque.
  const weaponBoolZero = Object.fromEntries(
    rules.contents
      .filter((x) => x.type === 'arma')
      .flatMap((x) => Object.entries(fieldsOf(x.data)).filter(([, v]) => typeof v === 'boolean').map(([k]) => [k, false])),
  );
  const buildAttack = (sp: AttackSpec): SheetAttack => {
    const actx = { ...fullCtx, arma: { ...weaponBoolZero, ...sp.arma }, golpe: sp.golpe ?? golpeZero };
    const attack = (formulas.bonusAtaque ? safeEval(formulas.bonusAtaque, actx, `ataque de ${sp.name}`) : 0) + sumFor('ataque', actx, sp.scope);
    const dmgBonus = (formulas.bonusDano ? safeEval(formulas.bonusDano, actx, `dano de ${sp.name}`) : 0) + sumFor('dano', actx, sp.scope);
    const steps = Math.trunc(sumFor('dano.passo', actx, sp.scope));
    const extraDice = Math.trunc(sumFor('dano.dados', actx, sp.scope));
    let dice = steps && damageTable ? stepDamage(sp.dano, steps, damageTable) : sp.dano;
    // O crítico multiplica os dados da arma com passos, não dados extras nem bônus numéricos.
    const critDice = /\d*d\d+/i.test(dice) ? dice : undefined;
    if (extraDice) dice = addDice(dice, extraDice);
    dice += diceFor(actx, sp.scope);
    const crit = parseCritical(sp.critico);
    const threat = crit ? Math.max(2, crit.threat - Math.trunc(sumFor('critico.margem', actx, sp.scope))) : undefined;
    const multiplier = crit ? Math.max(2, crit.multiplier + Math.trunc(sumFor('critico.multiplicador', actx, sp.scope))) : undefined;
    return {
      itemId: sp.id,
      name: sp.name,
      attack,
      damage: dmgBonus ? `${dice}${dmgBonus > 0 ? '+' : ''}${dmgBonus}` : dice,
      critical: crit ? formatCritical(threat!, multiplier!) : undefined,
      threat,
      multiplier,
      range: sp.alcance,
      damageType: sp.tipo,
      ...(critDice ? { critDice } : {}),
      melee: !sp.arma.distancia,
    };
  };

  // Armas equipadas (somem nas formas em que o equipamento desaparece).
  const hideWeapons = situations.some((x) => x.value > 0 && unarmedSituations.has(x.key));
  const weaponSpecs: AttackSpec[] = [];
  for (const it of c.inventory) {
    if (it.kind !== 'arma' || !it.equipped || hideWeapons) continue;
    const f: Fields = { ...fieldsOf(it.uid ? findContent(rules, it.uid)?.data : undefined), ...(it.fields ?? {}) };
    const flags = weaponFlags(f);
    const dano = str(f.dano) || '0';
    const parts = dano.split('/');
    const alcance = str(f.alcance);
    const range = alcance && alcance !== '—' ? alcance : undefined;
    const base = { scope: it.id, critico: str(f.critico), tipo: str(f.tipoDano) || undefined };
    if (f.adaptavel && parts.length === 2) {
      // Adaptável: "pode ser usada com as duas mãos para aumentar seu dano" (o dano com duas mãos vem da tabela).
      weaponSpecs.push({ ...base, id: it.id, name: `${it.name} (uma mão)`, dano: parts[0]!, alcance: range, arma: flags });
      weaponSpecs.push({ ...base, id: `${it.id}:duas-maos`, name: `${it.name} (duas mãos)`, dano: parts[1]!, arma: { ...flags, duasMaos: true, leve: false } });
    } else weaponSpecs.push({ ...base, id: it.id, name: it.name, dano: f.dupla ? parts[0]! : dano, alcance: range, arma: flags });
    // Arma corpo a corpo com alcance também pode ser arremessada (teste de Pontaria, soma Força).
    if (!flags.distancia && range) {
      weaponSpecs.push({ ...base, id: `${it.id}:arremesso`, name: `${it.name} (arremesso)`, dano: parts[0]!, alcance: range, arma: { ...flags, distancia: true, arremesso: true, disparo: false } });
    }
  }

  // Ataques declarados pelos assuntos (desarmado, armas naturais): "Nome|dano|crítico|tipo|natureza|condição".
  // Mesmo nome é a mesma arma: vale a de maior dano médio entre as que se aplicam.
  const declared = new Map<string, { avg: number; spec: AttackSpec }>();
  const declareAttacks = (e: Entry | undefined) => {
    for (const raw of list(fieldsOf(e).ataques)) {
      const [name = '', dano = '', critico = '', tipo = '', natureza = '', cond = ''] = raw.split('|').map((x) => x.trim());
      if (!name || !dano) continue;
      const arma = { distancia: false, arremesso: false, disparo: false, desarmado: natureza === 'desarmado', natural: natureza === 'natural', leve: true, duasMaos: false, agil: false, fogo: false };
      if (cond && !safeEval(cond, { ...fullCtx, arma }, `ataque ${name}`)) continue;
      const avg = averageDice(dano);
      const prev = declared.get(name);
      if (!prev || avg > prev.avg) declared.set(name, { avg, spec: { id: `ataque:${normalizeSearch(name)}`, name, dano, critico, tipo: tipo && tipo !== '—' ? tipo : undefined, arma } });
    }
  };
  for (const se of skillEntries) declareAttacks(se.data);
  declareAttacks(raceEntry);
  declareAttacks(findContent(rules, c.origin?.uid)?.data);
  declareAttacks(findContent(rules, c.deity?.uid)?.data);
  classEntries.forEach((e) => declareAttacks(e));
  for (const a of c.abilities) if (a.uid) declareAttacks(findContent(rules, a.uid)?.data);
  for (const it of c.inventory) if (it.equipped && it.uid) declareAttacks(findContent(rules, it.uid)?.data);
  const allSpecs = [...weaponSpecs, ...[...declared.values()].map((d) => d.spec)];
  const attacks: SheetAttack[] = allSpecs.map(buildAttack);

  const strikes: SheetStrike[] = strikeAbilities.map(({ a, e }) => {
    const conf = c.strikes?.[a.id];
    const effects = list(fieldsOf(e).efeitosGolpe).map((raw) => {
      // Marcas (6º campo): "vantagem" (rola dois dados), "perdaPV:N" (perde N PV ao usar), "limitePV:F" (só com PV ≤ F do máximo),
      // "teleguiado" (ignora camuflagem e cobertura leves), "ignoraRD:N", "empurra" (1,5m a cada 10 de dano), "area" (todas as
      // criaturas em alcance curto), "alcance:N" (passos de alcance), "acaoCompleta", "arremesso" (só armas de arremesso),
      // "magia:N" (lança uma magia de até N círculo; o custo dela soma no golpe).
      const [key = '', label = key, cost = '0', max = '1', text = '', flags = ''] = raw.split('|').map((x) => x.trim());
      const m = Math.max(1, Number(max) || 1);
      const flag = (name: string) => flags.split(',').map((f) => f.split(':')).find(([n]) => n === name);
      return {
        key,
        label,
        cost: Number(cost) || 0,
        max: m,
        value: Math.max(0, Math.min(m, Math.floor(conf?.effects?.[key] ?? 0))),
        text,
        ...(flag('vantagem') ? { advantage: true } : {}),
        ...(flag('perdaPV') ? { lifeCost: Number(flag('perdaPV')![1]) || 0 } : {}),
        ...(flag('limitePV') ? { maxLifeFraction: Number(flag('limitePV')![1]) || 0 } : {}),
        flags: Object.fromEntries(flags.split(',').filter(Boolean).map((f) => { const [n = '', v = '1'] = f.split(':'); return [n.trim(), Number(v) || 1]; })) as Record<string, number>,
      };
    });
    // "A soma deles será o custo do Golpe Pessoal (mínimo 1 PM)."
    const cost = Math.max(1, effects.reduce((sum, x) => sum + x.cost * x.value, 0));
    const chosen = effects.filter((x) => x.value > 0);
    const lifeCost = chosen.reduce((sum, x) => sum + (x.lifeCost ?? 0) * x.value, 0);
    const limits = chosen.map((x) => x.maxLifeFraction).filter((x): x is number => !!x);
    const golpe = { ...golpeZero, ...Object.fromEntries(effects.map((x) => [x.key, x.value])) };
    const base = allSpecs.find((w) => w.id === conf?.itemId) ?? allSpecs[0];
    const has = (f: string) => chosen.some((x) => x.flags[f] !== undefined);
    const sumFlag = (f: string) => chosen.reduce((sum, x) => sum + (x.flags[f] ?? 0) * x.value, 0);
    const target = {
      ...(has('teleguiado') ? { ignoreLight: true } : {}),
      ...(has('ignoraRD') ? { ignoreRd: sumFlag('ignoraRD') } : {}),
      ...(has('empurra') ? { push: true } : {}),
      ...(has('area') ? { area: true } : {}),
    };
    const baseRange = base?.alcance ?? (base && !base.arma.distancia ? 'Corpo a corpo' : undefined);
    const spellCircle = has('magia') ? Math.max(...chosen.map((x) => x.flags.magia ?? 0)) : undefined;
    return {
      abilityId: a.id,
      name: a.name,
      itemId: base?.id,
      effects: effects.map(({ flags: _f, ...x }) => x),
      cost,
      ...(has('alcance') ? { range: stepRange(baseRange, sumFlag('alcance')) } : baseRange ? { range: baseRange } : {}),
      ...(has('acaoCompleta') ? { fullAction: true } : {}),
      ...(Object.keys(target).length ? { target } : {}),
      ...(spellCircle ? { spellCircle, ...(conf?.spellId ? { spellId: conf.spellId } : {}) } : {}),
      ...(has('arremesso') ? { thrownOnly: true, ...(base && !base.arma.arremesso ? { thrownMismatch: true } : {}) } : {}),
      ...(chosen.some((x) => x.advantage) ? { advantage: true } : {}),
      ...(lifeCost ? { lifeCost } : {}),
      ...(limits.length ? { maxLifeFraction: Math.min(...limits) } : {}),
      attack: base ? buildAttack({ ...base, id: `golpe:${a.id}`, name: `${a.name} (${base.name})`, golpe }) : undefined,
    };
  });

  // Resistências específicas (alvo "resistencias.<chave>") e deslocamentos especiais ("deslocamentos.<tipo>"),
  // com as condições avaliadas na ficha. Deslocamentos não somam: vale o maior.
  const collect = (prefix: string, labels: Record<string, string>, best: boolean): SheetResistance[] => {
    const out: SheetResistance[] = [];
    for (const m of modifiers) {
      if (!m.target.startsWith(prefix) || m.op !== 'add' || !applies(m, fullCtx)) continue;
      const key = m.target.slice(prefix.length);
      const v = safeEval(m.value, fullCtx, `${prefix}${key}`);
      if (!v) continue;
      let r = out.find((x) => x.key === key);
      if (!r) out.push((r = { key, label: labels[key] ?? key, value: 0, sources: [] }));
      if (best && v > r.value) {
        r.value = v;
        r.sources = [];
      } else if (best && v < r.value) continue;
      else if (!best) r.value += v;
      if (m.source && !r.sources.includes(m.source)) r.sources.push(m.source);
    }
    return out;
  };
  const resistances = collect('resistencias.', RESIST_LABELS, false);
  const movements = collect('deslocamentos.', MOVE_LABELS, true);
  // Teste de manobra: fórmula bonusManobra do pacote (Luta) + alvo "manobra" (tamanho, formas).
  const maneuver = formulas.bonusManobra ? safeEval(formulas.bonusManobra, fullCtx, 'teste de manobra') + sumFor('manobra', fullCtx) : undefined;

  // CD: 10 + metade do nível + atributo (fórmula cdEfeito do pacote); magias usam o atributo-chave da classe.
  let dcs: SheetDcs | undefined;
  if (formulas.cdEfeito) {
    const dcFor = (attr: string) => safeEval(formulas.cdEfeito, { ...fullCtx, efeito: { atributo: atributos[attr] ?? 0 } }, 'CD');
    const spellBonus = sumFor('cdMagia', fullCtx);
    // Venenos: "CD definida pelo aplicador do veneno, atributo-chave Int".
    const hasPoison =
      modifiers.some((m) => m.target === 'cdVeneno') || c.inventory.some((it) => normalizeSearch(str((it.fields ?? {}).categoriaItem)).includes('veneno'));
    dcs = {
      attributes: attributes.map((a) => ({ id: a.id, abbr: a.abbr, value: dcFor(a.id) })),
      spells: c.classes.flatMap((cl) => {
        const k = keyAttributeOf(cl.uid);
        return k ? [{ classUid: cl.uid, className: cl.name, attribute: k.attr, value: dcFor(k.attr) + spellBonus, options: k.options }] : [];
      }),
      ...(hasPoison ? { poison: dcFor('int') + sumFor('cdVeneno', fullCtx) } : {}),
    };
  }

  // "CD For", "CD Car"… nos textos dos golpes e dos usos viram o número (10 + metade do nível + atributo).
  const withDcs = (text: string) =>
    dcs
      ? text.replace(/\bCD (For|Des|Con|Int|Sab|Car)\b/g, (whole, abbr: string) => {
          const d = dcs!.attributes.find((x) => x.abbr.toLowerCase() === abbr.toLowerCase());
          return d ? `CD ${d.value}` : whole;
        })
      : text;
  for (const st of strikes) for (const ef of st.effects) ef.text = withDcs(ef.text);

  // Custo das magias: "custoMagia" e "custoMagia.<escola>" (negativos são reduções, que "não são cumulativas": vale a maior);
  // "custoMagia.metade" reduz à metade depois das reduções (arredondando para baixo). "Uma habilidade nunca pode ter seu
  // custo reduzido para menos de 1 PM."
  // As condições podem usar magia.circulo, magia.arcana/divina/universal e magia.marca.<chave>.
  const spellCostRule = (school: string, sctx: EvalContext): { adjust: number; half: boolean } => {
    const values = modifiers
      .filter((m) => (m.target === 'custoMagia' || (school && m.target === `custoMagia.${school}`)) && m.op === 'add' && applies(m, sctx))
      .map((m) => safeEval(m.value, sctx, 'custo de magia'));
    const raise = values.filter((v) => v > 0).reduce((a, b) => a + b, 0);
    const cut = Math.min(0, ...values);
    const half = modifiers.some((m) => m.target === 'custoMagia.metade' && m.op === 'add' && applies(m, sctx) && safeEval(m.value, sctx, 'custo de magia') > 0);
    return { adjust: raise + cut, half };
  };
  // Marcas que o jogador põe em magias ("chave|Rótulo|condição"), ex.: magias escolhidas da Linhagem Rubra.
  const spellMarks: { key: string; label: string; source: string }[] = [];
  for (const { e, source } of ownEntries)
    for (const raw of list(fieldsOf(e).marcasMagia)) {
      const [key = '', label = key, cond = ''] = raw.split('|').map((x) => x.trim());
      if (key && !spellMarks.some((x) => x.key === key) && (!cond || safeEval(cond, fullCtx, `marca ${label}`))) spellMarks.push({ key, label, source });
    }

  // Magias (a CD aparece nas que pedem teste de resistência; "cdMagia.<escola>" soma na escola).
  const spells: SheetSpell[] = c.spells.map((sp) => {
    const entry = findContent(rules, sp.uid)?.data;
    const ef = fieldsOf(entry);
    const circle = sp.circle ?? circleOf(entry);
    const school = normalizeSearch(str(ef.escola)).replace(/[^a-z0-9]/g, '');
    const tipo = normalizeSearch(str(ef.tipo));
    // Dano da magia ("6d6|fogo", lido do texto pelo pacote); "magia.danoPorDado" soma por dado (Linhagem Dracônica).
    const [danoDados = '', danoTipo = ''] = str(ef.danoMagia).split('|').map((x) => x.trim());
    const marks = (sp.marks ?? []).filter((k) => spellMarks.some((x) => x.key === k));
    const magia = {
      circulo: circle ?? 0,
      arcana: tipo.startsWith('arcan'),
      divina: tipo.startsWith('divin'),
      universal: tipo.startsWith('univers'),
      marca: { ...declaredZero.marca, ...Object.fromEntries(spellMarks.map((x) => [x.key, marks.includes(x.key) ? 1 : 0])) },
      dano: Object.fromEntries(['acido', 'eletricidade', 'fogo', 'frio', 'luz', 'trevas', 'essencia', 'psiquico', 'impacto', 'corte', 'perfuracao'].map((t) => [t, normalizeSearch(danoTipo) === t ? 1 : 0])),
    };
    const sctx = { ...fullCtx, magia };
    const rule = spellCostRule(school, sctx);
    const costBase = formulas.custoMagia && circle !== undefined ? safeEval(formulas.custoMagia, sctx, `custo de ${sp.name}`) : null;
    const cost = costBase === null ? null : finalSpellCost(costBase, rule.adjust, rule.half);
    let damage: string | undefined;
    if (danoDados) {
      const perDie = Math.trunc(sumFor('magia.danoPorDado', sctx));
      const dice = [...danoDados.matchAll(/(\d*)d\d+/gi)].reduce((n, m) => n + (Number(m[1]) || 1), 0);
      damage = perDie && dice ? `${danoDados}+${perDie * dice}` : danoDados;
    }
    const enhancements = parseEnhancements(str(ef.aprimoramentos));
    const dc = dcs?.spells.length && str(ef.resistencia) ? Math.max(...dcs.spells.map((x) => x.value)) + (school ? sumFor(`cdMagia.${school}`, fullCtx) : 0) : undefined;
    return { id: sp.id, uid: sp.uid, name: sp.name, circle, cost, ...(enhancements.length ? { enhancements } : {}), ...(dc !== undefined ? { dc } : {}), ...(marks.length ? { marks } : {}),
      ...(cost !== null && cost !== costBase ? { costRule: { base: costBase!, adjust: rule.adjust, half: rule.half } } : {}),
      ...(damage ? { damage, ...(danoTipo ? { damageType: danoTipo } : {}) } : {}),
    };
  });

  // Conjurador: o custo da magia escolhida (até o círculo do efeito) soma no golpe.
  for (const st of strikes) {
    if (!st.spellCircle || !st.spellId) continue;
    const sp = spells.find((x) => x.id === st.spellId && (x.circle ?? 99) <= st.spellCircle! && x.cost !== null);
    if (!sp) {
      delete st.spellId;
      continue;
    }
    st.spellCost = sp.cost!;
    st.cost += sp.cost!;
  }

  // Usos com custo ("chave|Rótulo|custo|nível mínimo na classe|máximo|rolagem|condição|efeito"): custo e rolagem podem
  // usar n (intensidade); "{expr}" na rolagem é calculado. Efeito: vazio gasta PM; "recupera" devolve PM; "temp" dá PM
  // temporários.
  // Efeito (8º campo): vazio gasta PM; "recupera"; "temp"; "metade" (Durão); "liga:<situação>"; "ataque[:nome sugerido]"
  // (ataque extra); "teste:<expr>" (teste de ataque com bônus); "rerola"; "melhor" (rola de novo e fica com o melhor);
  // "alvo:ignoraRD=N|metadeErro|porAcerto=N|area|desprevenido" (opção do ataque contra o alvo); "rd:<expr>" (RD contra um dano).
  const useEffect = (effect: string, label: string): Pick<SheetUse, 'effect' | 'situation' | 'attackHint' | 'testBonus' | 'target' | 'rd'> => {
    const [kind = '', arg = ''] = effect.split(/:(.*)/s).map((x) => x.trim());
    switch (kind) {
      case 'recupera':
        return { effect: 'recover' };
      case 'temp':
        return { effect: 'temp' };
      case 'metade':
        return { effect: 'halve' };
      case 'liga':
        return arg ? { effect: 'situation', situation: arg } : { effect: 'spend' };
      case 'ataque':
        return { effect: 'attack', ...(arg ? { attackHint: arg } : {}) };
      case 'teste':
        return { effect: 'test', testBonus: arg ? Math.floor(safeEval(arg, fullCtx, `bônus de ${label}`)) : 0 };
      case 'rerola':
        return { effect: 'reroll' };
      case 'melhor':
        return { effect: 'best' };
      case 'alvo': {
        const [n = '', v = ''] = arg.split('=');
        const t = n === 'ignoraRD' ? { ignoreRd: Number(v) || 0 } : n === 'metadeErro' ? { halfOnMiss: true } : n === 'porAcerto' ? { perHit: Number(v) || 0 } : n === 'area' ? { area: true } : n === 'desprevenido' ? { flatFooted: true } : {};
        return { effect: 'target', target: t };
      }
      case 'rd':
        return { effect: 'reduce', rd: Math.max(0, Math.floor(safeEval(arg, fullCtx, `RD de ${label}`))) };
      default:
        return { effect: 'spend' };
    }
  };
  const uses: SheetUse[] = [];
  for (const { e, source, classLevel } of ownEntries)
    for (const raw of list(fieldsOf(e).usos)) {
      const [key = '', label = key, costExpr = '0', minLevel = '0', maxExpr = '1', rollT = '', cond = '', effect = ''] = raw.split('|').map((x) => x.trim());
      if (!key || uses.some((u) => u.key === key)) continue;
      if (classLevel !== undefined && classLevel < (Number(minLevel) || 0)) continue;
      if (cond && !safeEval(cond, fullCtx, `condição de ${label}`)) continue;
      const max = Math.max(1, Math.min(20, Math.floor(safeEval(maxExpr, fullCtx, `máximo de ${label}`)) || 1));
      const options = Array.from({ length: max }, (_, i) => {
        const c2 = { ...fullCtx, n: i + 1 };
        const roll = rollT ? rollT.replace(/\{([^}]+)\}/g, (_m, ex: string) => String(Math.floor(safeEval(ex, c2, `rolagem de ${label}`)))) : '';
        return { cost: Math.max(0, Math.floor(safeEval(costExpr, c2, `custo de ${label}`))), ...(roll ? { roll } : {}) };
      });
      uses.push({ key, label: withDcs(label), source, options, ...useEffect(effect, `${label}`) });
    }

  // Dano sofrido: Evasão (alvo "evasao": 1 = Evasão, 2 = aprimorada; vale o maior), RD geral e por tipo, imunidades
  // e os usos que reduzem o dano à metade (Durão).
  const evasion = Math.max(0, ...modifiers.filter((m) => m.target === 'evasao' && m.op === 'add' && applies(m, fullCtx)).map((m) => safeEval(m.value, fullCtx, 'evasão')));
  const rdOf: Record<string, number> = {};
  const immune: string[] = [];
  for (const r of resistances) {
    if (r.key === 'rd') rdOf.geral = r.value;
    else if (/^rd[A-Z]/.test(r.key)) rdOf[normalizeSearch(r.key.slice(2))] = r.value;
    else if (/^imune[A-Z]/.test(r.key) && r.value > 0) immune.push(normalizeSearch(r.key.slice(5)));
  }
  const pvResource = rules.resources.find((r) => r.id === 'pv')?.id ?? rules.resources[0]?.id;
  const damage: SheetDamage | undefined = pvResource
    ? {
        resource: pvResource,
        evasion,
        rd: rdOf,
        immune,
        halvers: uses.filter((u) => u.effect === 'halve').map((u) => ({ key: u.key, label: u.label, cost: u.options[0]!.cost })),
        reducers: uses.filter((u) => u.effect === 'reduce' && (u.rd ?? 0) > 0).map((u) => ({ key: u.key, label: u.label, cost: u.options[0]!.cost, rd: u.rd! })),
      }
    : undefined;

  // Recursos.
  const resources = rules.resources.map((r) => {
    const max = r.max ? (derived.values[r.max] ?? safeEval(r.max, fullCtx, `máximo de ${r.name}`)) : 0;
    const st = c.resources[r.id];
    return { id: r.id, label: resourceLabels[r.id] ?? r.name, max, current: st ? st.current : max, temp: st?.temp ?? 0 };
  });

  // Carga.
  const used = c.inventory.reduce((s, it) => s + (Number(it.slots) || 0) * (Number(it.qty) || 0), 0);
  const loadMax = Number.isFinite(derived.values.carga) ? derived.values.carga! : null;

  // ----- Validação -----
  if (c.kind === 'character') {
    if (!c.race) issues.push({ id: 'sem-raca', state: 'warning', message: 'Nenhuma raça escolhida.' });
    if (!c.classes.length) issues.push({ id: 'sem-classe', state: 'warning', message: 'Nenhuma classe escolhida.' });
  }
  const pb = c.attributeMethod === 'pontos' ? support.pointBuy(rules) : null;
  if (pb) {
    let spent = 0;
    for (const a of attrs) {
      const v = c.baseAttributes[a.id] ?? 0;
      if (!(v in pb.costs)) issues.push({ id: `atributo-fora:${a.id}`, state: 'invalid', message: `${a.label} ${v} está fora da tabela de compra de pontos.` });
      else spent += pb.costs[v]!;
    }
    if (spent > pb.budget) issues.push({ id: 'pontos-atributos', state: 'invalid', message: `Atributos custam ${spent} pontos; o limite é ${pb.budget}.` });
    else if (spent < pb.budget) issues.push({ id: 'pontos-sobrando', state: 'warning', message: `Ainda há ${pb.budget - spent} ponto(s) de atributo para distribuir.` });
  }
  if (classEntries.length) {
    const first = parseClassSkills(classEntries[0], rules);
    const allowed = first.fixed.length + first.alternatives.length + first.choose + Math.max(0, atributos.int ?? 0);
    const trained = skills.filter((s) => s.trained).length;
    // A origem pode conceder até duas perícias adicionais.
    if (trained > allowed + 2) {
      issues.push({ id: 'pericias-excedentes', state: 'warning', message: `${trained} perícias treinadas; a classe inicial concede ${allowed} (mais as da origem).` });
    }
  }
  const profText = normalizeSearch(proficiencies.join(' '));
  for (const it of c.inventory.filter((x) => x.equipped)) {
    const f = it.fields ?? {};
    let need: string | null = null;
    if (it.kind === 'arma') {
      const p = normalizeSearch(str(f.proficiencia));
      if (p.includes('marcia')) need = 'marciais';
      else if (p.includes('exotic')) need = 'exotica';
      else if (p.includes('fogo')) need = 'fogo';
    } else if (it.kind === 'armadura') {
      const cat = normalizeSearch(str(f.categoria));
      if (cat.includes('pesada')) need = 'pesadas';
      else if (cat.includes('escudo')) need = 'escudo';
    }
    if (need && classEntries.length && !profText.includes(need)) {
      issues.push({ id: `proficiencia:${it.id}`, state: 'warning', message: `Sem proficiência aparente para ${it.name} (verifique as proficiências da classe).` });
    }
  }
  if (loadMax !== null && used > loadMax) {
    issues.push({ id: 'sobrecarga', state: 'warning', message: `Carga ${used}/${loadMax}: personagem sobrecarregado.` });
  }
  for (const a of c.abilities) {
    const e = a.uid ? findContent(rules, a.uid)?.data : undefined;
    for (const [i, r] of (e?.mechanics?.requirements ?? []).entries()) {
      let ok = true;
      try {
        ok = Boolean(evaluate(r.expr, fullCtx, { missing }).value);
      } catch {
        ok = false;
      }
      if (!ok) issues.push({ id: `requisito:${a.id}:${r.id ?? i}`, state: r.severity ?? 'invalid', message: `${a.name}: ${r.message}` });
    }
  }
  // Pré-requisitos escritos em texto ("Des 1, Estilo de Arremesso").
  for (const a of c.abilities) {
    const e = a.uid ? findContent(rules, a.uid)?.data : undefined;
    const text = str(fieldsOf(e).preRequisitos);
    if (!text) continue;
    const failed = unmetPrerequisites(text, {
      attributes: atributos,
      attrs,
      level,
      classLevels: Object.fromEntries(c.classes.map((cl) => [normalizeSearch(cl.name), cl.levels])),
      trained: new Set(skills.filter((s) => s.trained).map((s) => normalizeSearch(s.name))),
      abilities: new Set(c.abilities.filter((x) => x.id !== a.id).map((x) => normalizeSearch(x.name))),
      knownAbility: (name) => rules.contents.some((rc) => rc.type === 'poder' && normalizeSearch(rc.title) === normalizeSearch(name)),
    });
    if (failed.length) issues.push({ id: `pre-requisito:${a.id}`, state: 'invalid', message: `${a.name}: pré-requisito não atendido (${failed.join('; ')}).` });
  }
  // Exceções do mestre.
  const waived = new Set(c.exceptions);
  const finalIssues = issues.map((i) => (waived.has(i.id) ? { ...i, state: 'warning' as const, waived: true } : i));

  // Experiência.
  const xp = support.xpTable(rules);
  let levelByXp: number | null = null;
  let nextLevelXp: number | null = null;
  if (xp) {
    levelByXp = xp.filter((min) => c.xp >= min).length || 1;
    nextLevelXp = xp[level] ?? null;
  }

  return {
    attributes,
    derived,
    resources,
    skills,
    attacks,
    spells,
    classFeatures,
    load: { used, max: loadMax },
    issues: finalIssues,
    state: worstState(finalIssues.map((i) => i.state)),
    context: fullCtx,
    levelByXp,
    nextLevelXp,
    situations,
    ...(resistances.length ? { resistances } : {}),
    ...(movements.length ? { movements } : {}),
    ...(maneuver !== undefined ? { maneuver } : {}),
    ...(choices.length ? { choices } : {}),
    ...(spellMarks.length ? { spellMarks } : {}),
    ...(uses.length ? { uses } : {}),
    ...(damage ? { damage } : {}),
    ...(dcs ? { dcs } : {}),
    ...(strikes.length ? { strikes } : {}),
  };
}

/** Propriedades da arma para as condições (arma.distancia, arremesso, disparo, leve, agil, fogo… e os campos verdadeiro/falso). */
function weaponFlags(f: Fields): Record<string, boolean> {
  const tags = list(f.tags).map(normalizeSearch);
  const alcance = str(f.alcance);
  const distancia = tags.length ? tags.some((t) => t.includes('distancia')) : !!alcance && alcance !== '—';
  const bools = Object.fromEntries(Object.entries(f).filter(([, v]) => typeof v === 'boolean')) as Record<string, boolean>;
  const emp = normalizeSearch(str(f.empunhadura));
  return {
    ...bools,
    distancia,
    arremesso: !!f.arremesso,
    disparo: distancia && !f.arremesso,
    desarmado: false,
    natural: false,
    leve: emp.includes('leve') || tags.includes('leve'),
    duasMaos: emp.includes('duas') || tags.some((t) => t.includes('duas maos')),
    agil: !!f.agil,
    fogo: normalizeSearch(str(f.proficiencia)).includes('fogo'),
  };
}

/** Dano médio de "2d6+1" (para escolher a melhor entre armas de mesmo nome). */
export function averageDice(dice: string): number {
  let total = 0;
  for (const m of dice.replace(/\s/g, '').matchAll(/([+-]?)(\d*)d(\d+)|([+-]?)(\d+)/gi)) {
    if (m[3]) total += (m[1] === '-' ? -1 : 1) * (Number(m[2]) || 1) * ((Number(m[3]) + 1) / 2);
    else total += (m[4] === '-' ? -1 : 1) * Number(m[5]);
  }
  return total;
}

/** "Um dado extra de dano do mesmo tipo": 2d6 → 3d6 (em cada parte de "1d8/1d10"). */
export function addDice(dice: string, n: number): string {
  return dice
    .split('/')
    .map((part) => part.replace(/^(\d*)d(\d+)/i, (_, a: string, b: string) => `${Math.max(1, (Number(a) || 1) + n)}d${b}`))
    .join('/');
}

/** "19/x3" → { threat: 19, multiplier: 3 }; "x4" → 20 e 4; "18" → 18 e 2. Vazio → null. */
export function parseCritical(text: string): { threat: number; multiplier: number } | null {
  const t = text.replace(/\s/g, '').toLowerCase();
  if (!t || t === '—' || t === '-') return null;
  const threat = /^(\d+)/.exec(t);
  const mult = /x(\d+)/.exec(t);
  if (!threat && !mult) return null;
  return { threat: threat ? Number(threat[1]) : 20, multiplier: mult ? Number(mult[1]) : 2 };
}

/** Escreve o crítico no formato do livro: "19", "x3", "19/x3". */
export function formatCritical(threat: number, multiplier: number): string {
  if (threat >= 20) return `x${multiplier}`;
  return multiplier === 2 ? String(threat) : `${threat}/x${multiplier}`;
}

const normDice = (d: string) => d.toLowerCase().replace(/\s|\(.*?\)/g, '').replace(/^d/, '1d');

/**
 * Aumenta (ou diminui) o dano em passos pela tabela de dano de armas do pacote:
 * cada passo anda uma coluna a partir da coluna "Normal" (ou de onde o dado aparecer).
 * "1d8/1d10" muda as duas partes. Sem próxima coluna, o dano fica no máximo.
 */
export function stepDamage(dice: string, steps: number, table: { columns: string[]; rows: { cells: string[] }[] }): string {
  const normalCol = Math.max(0, table.columns.findIndex((c) => normalizeSearch(c) === 'normal'));
  const grid = table.rows.map((r) => r.cells.map((cell) => cell.split(/,|\bou\b/).map(normDice).filter(Boolean)));
  const one = (start: string): string => {
    let cur = normDice(start);
    const dir = steps > 0 ? 1 : -1;
    for (let i = 0; i < Math.abs(steps); i++) {
      let next: string | undefined;
      const inNormal = grid.find((row) => row[normalCol]?.includes(cur) && row[normalCol + dir]?.length);
      if (inNormal) next = inNormal[normalCol + dir]![0];
      else
        for (const row of grid) {
          const col = row.findIndex((opts) => opts.includes(cur));
          if (col >= 0 && row[col + dir]?.length) {
            next = row[col + dir]![0];
            break;
          }
        }
      if (!next) break;
      cur = next;
    }
    return cur;
  };
  return dice
    .split('/')
    .map((part) => (/^\d*d\d+$/i.test(part.trim()) || /^\d+$/.test(part.trim()) ? one(part.trim()) : part))
    .join('/');
}

/** "- **+1 PM:** aumenta o número de alvos em +1." → { cost: 1, text: "aumenta o número de alvos em +1." } */
export function parseEnhancements(text: string): { cost: number; text: string }[] {
  const out: { cost: number; text: string }[] = [];
  for (const m of text.matchAll(/\*\*\+\s*(\d+)\s*PM:?\*\*:?\s*(.+)/g)) out.push({ cost: Number(m[1]), text: m[2]!.trim() });
  return out;
}

/** Fonte gravada nos modificadores das perícias escolhidas pela raça ("Deformidade (Lefou)"). */
export function raceChoiceSource(f: Fields, raceName: string | undefined): string {
  return `${str(f.fontePericiasEscolha) || 'Raça'} (${raceName ?? 'raça'})`;
}

export interface PrerequisiteContext {
  attributes: Record<string, number>;
  attrs: AttributeDef[];
  level: number;
  classLevels: Record<string, number>;
  trained: Set<string>;
  abilities: Set<string>;
  /** O nome é de um poder do pacote? (só esses são verificados como "possui o poder"). */
  knownAbility: (name: string) => boolean;
}

/**
 * Verifica os pré-requisitos que dá para ler do texto: atributo mínimo ("Des 1"),
 * perícia treinada, nível de personagem/classe e posse de outro poder. "A ou B"
 * passa se qualquer um passar. Itens que não seguem esses formatos não são
 * verificados (nunca reprovam). Retorna os itens não atendidos.
 */
export function unmetPrerequisites(text: string, ctx: PrerequisiteContext): string[] {
  const check = (raw: string): boolean | null => {
    const item = raw.trim().replace(/\.$/, '');
    let m = item.match(/^([\p{L}]{3,})\s+([+\-–−]?\d+)$/u);
    if (m) {
      const id = attributeIdFromName(ctx.attrs, m[1]!);
      return id ? (ctx.attributes[id] ?? 0) >= parseNumber(m[2]!) : null;
    }
    m = item.match(/^treinad[oa] em (.+)$/i);
    if (m) {
      const name = normalizeSearch(m[1]!.replace(/\s*\(.*\)\s*$/, ''));
      return ctx.trained.has(name) || [...ctx.trained].some((t) => t.startsWith(`${name} `) || t.startsWith(`${name}(`));
    }
    m = item.match(/^(\d+)º nível de personagem/i);
    if (m) return ctx.level >= Number(m[1]);
    m = item.match(/^(\d+)º nível de ([\p{L}]+)$/iu);
    if (m) return (ctx.classLevels[normalizeSearch(m[2]!)] ?? 0) >= Number(m[1]);
    if (ctx.knownAbility(item)) return ctx.abilities.has(normalizeSearch(item));
    return null;
  };
  const failed: string[] = [];
  for (const part of text.split(/,\s*/)) {
    // "treinado em Pontaria ou Luta": o prefixo vale para todas as alternativas.
    const pre = part.trim().match(/^(treinad[oa] em )(.+)$/i);
    const alts = (pre ? pre[2]!.split(/\s+ou\s+/i).map((x) => pre[1] + x) : part.split(/\s+ou\s+/i)).map(check);
    if (alts.some((r) => r === true) || alts.every((r) => r === null)) continue;
    if (alts.some((r) => r === false)) failed.push(part.trim());
  }
  return failed;
}

const support = createT20Support(T20_ATTRS, { pv: 'Pontos de Vida', pm: 'Pontos de Mana' });
export const tormenta20Character = support;
