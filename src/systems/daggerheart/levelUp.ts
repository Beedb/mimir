/**
 * Subir de nível em Daggerheart ("Subindo de Nível"): conquistas do patamar, duas opções de
 * avanço marcadas no guia de classe, limiares (somam o nível pela fórmula) e uma carta de
 * domínio nova. Os espaços de cada opção, o patamar de cada nível e o valor das Experiências
 * vêm do pacote (`rules.tables` "avancos" e `rules.formulas`).
 *
 * Marcações gravadas em `choices` do personagem:
 * - `dh.avancos.<patamar>`: uma linha por espaço marcado, com o id da opção;
 * - `dh.atributosMarcados`: atributos marcados no patamar atual (apagados nos níveis de conquista);
 * - `dh.subclasse`: cartas de subclasse aprimoradas já pegas (especialização, maestria);
 * - `dh.multiclasse`: [uid da classe, domínio, subclasse].
 */
import type { CharacterAbility, CharacterRecord } from '@/core/characters/types';
import { findContent, findTable, parseNumber, type SystemRules } from '@/core/characters/systemRules';
import { evaluateNumber } from '@/core/rules-engine';
import { createId, normalizeSearch } from '@/shared/utilities/ids';
import { classDomains, computeDhSheet, DH_ATTRS, domainCards, subclassDetails } from './character';
import { domainCardState, HAND_MAX, isDomainCard, RESERVE } from './cards';

export const MARKS = (tier: number) => `dh.avancos.${tier}`;
export const ATTR_MARKS = 'dh.atributosMarcados';
export const SUBCLASS_TAKEN = 'dh.subclasse';
export const MULTICLASS = 'dh.multiclasse';

export interface DhAdvOption {
  id: string;
  label: string;
  /** Espaços de marcação por patamar. */
  slots: Record<number, number>;
  /** Quantas das escolhas do nível a opção gasta (as caixas em negrito marcam duas). */
  cost: number;
}

/** Tabela "Opções de avanço" do pacote. */
export function advancementOptions(rules: SystemRules): DhAdvOption[] {
  const t = findTable(rules, 'avancos');
  if (!t) return [];
  return t.rows.map((r) => ({
    id: r.cells[0] ?? '',
    label: r.cells[1] ?? '',
    slots: { 2: parseNumber(r.cells[2]) || 0, 3: parseNumber(r.cells[3]) || 0, 4: parseNumber(r.cells[4]) || 0 },
    cost: parseNumber(r.cells[5]) || 1,
  }));
}

const formula = (rules: SystemRules, key: string, nivel = 1): number | null => {
  const f = rules.formulas[key];
  if (!f) return null;
  try {
    const v = evaluateNumber(f, { nivel });
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
};

export const dhTier = (rules: SystemRules, level: number) => formula(rules, 'patamar', level);
export const dhMaxLevel = (rules: SystemRules) => formula(rules, 'nivelMaximo');
export const dhChoicesPerLevel = (rules: SystemRules) => formula(rules, 'avancosPorNivel') ?? 2;

export const dhLevel = (c: CharacterRecord) => Math.max(1, c.classes.reduce((s, cl) => s + cl.levels, 0) || c.level || 1);

const marks = (c: CharacterRecord, key: string) => c.choices?.[key] ?? [];

/** Próxima carta de subclasse (especialização, depois maestria), se houver. */
export function nextSubclassCard(c: CharacterRecord, rules: SystemRules) {
  const cls = c.classes[0] ? findContent(rules, c.classes[0].uid) : undefined;
  const sub = subclassDetails(cls?.data).find((x) => x.name === c.subclass?.name);
  if (!cls || !sub) return null;
  const part = sub.later[marks(c, SUBCLASS_TAKEN).length];
  return part ? { classUid: cls.uid, subclass: sub.name, ...part } : null;
}

export interface DhSlot {
  tier: number;
  option: DhAdvOption;
  /** Espaços ainda livres. */
  free: number;
  /** Motivo para a opção estar cortada (multiclasse e subclasse se excluem). */
  blocked?: string;
}

/** Opções que podem ser marcadas ao chegar ao nível `level`: as do patamar e as livres dos anteriores. */
export function availableSlots(c: CharacterRecord, rules: SystemRules, level: number): DhSlot[] {
  const tier = dhTier(rules, level);
  if (!tier) return [];
  const multiTaken = Object.keys(c.choices ?? {}).some((k) => k.startsWith('dh.avancos.') && marks(c, k).includes('multiclasse'));
  const out: DhSlot[] = [];
  for (let t = 2; t <= tier; t++) {
    const used = marks(c, MARKS(t));
    for (const option of advancementOptions(rules)) {
      const total = option.slots[t] ?? 0;
      if (!total) continue;
      const free = total - used.filter((x) => x === option.id).length;
      let blocked: string | undefined;
      if (option.id === 'subclasse') {
        if (used.includes('multiclasse')) blocked = 'cortada pela multiclasse deste patamar';
        else if (!nextSubclassCard(c, rules)) blocked = 'sem outra carta de subclasse';
      }
      if (option.id === 'multiclasse') {
        if (multiTaken) blocked = 'a multiclasse só pode ser feita uma vez';
        else if (used.includes('subclasse')) blocked = 'cortada pela carta de subclasse deste patamar';
      }
      out.push({ tier: t, option, free, blocked });
    }
  }
  return out;
}

export interface DhPick {
  tier: number;
  option: string;
  /** atributos: os dois atributos marcados. */
  attrs?: string[];
  /** experiencias: ids das duas Experiências. */
  exps?: string[];
  /** carta: uid da carta de domínio. */
  card?: string;
  /** multiclasse: classe, domínio novo e subclasse (carta fundamental). */
  mcClass?: string;
  mcDomain?: string;
  mcSubclass?: string;
}

export interface DhLevelUpPlan {
  picks: DhPick[];
  /** Conquista: nome da Experiência nova (níveis 2, 5 e 8). */
  newExperience?: string;
  /** Carta de domínio do nível. */
  card?: string;
  /** Troca opcional: id da habilidade (carta) que sai e uid da carta que entra. */
  swapFrom?: string;
  swapTo?: string;
}

/**
 * Nível máximo da carta extra marcada num patamar: o último nível do patamar ("nível máx.: 4" no
 * 2º, "7" no 3º), nunca acima do nível do personagem.
 */
export function tierCardMax(rules: SystemRules, tier: number, level: number): number {
  const top = dhMaxLevel(rules) ?? level;
  let last = 0;
  for (let n = 1; n <= top; n++) if (dhTier(rules, n) === tier) last = n;
  return Math.min(level, last || level);
}

/** O nível novo começa um patamar (conquista). */
export const isAchievementLevel = (rules: SystemRules, newLevel: number) => {
  const a = dhTier(rules, newLevel - 1);
  const b = dhTier(rules, newLevel);
  return a !== null && b !== null && b > a;
};

/** Domínios do personagem e o da multiclasse (este com as cartas até a metade do nível, arredondada para cima). */
export function cardOptions(c: CharacterRecord, rules: SystemRules, level: number, mcDomain?: string) {
  const cls = c.classes[0] ? findContent(rules, c.classes[0].uid) : undefined;
  const owned = new Set(c.abilities.map((a) => a.uid).filter(Boolean));
  const multi = mcDomain ?? marks(c, MULTICLASS)[1];
  const list = [...domainCards(rules.contents, classDomains(cls?.data), level)];
  if (multi) for (const rc of domainCards(rules.contents, [multi], Math.ceil(level / 2))) if (!list.includes(rc)) list.push(rc);
  return list.filter((rc) => !owned.has(rc.uid));
}

/** Atributos que ainda podem ser marcados no patamar do nível novo. */
export function unmarkedAttributes(c: CharacterRecord, rules: SystemRules, newLevel: number): string[] {
  const marked = isAchievementLevel(rules, newLevel) ? [] : marks(c, ATTR_MARKS);
  return DH_ATTRS.map((a) => a.id).filter((id) => !marked.includes(id));
}

/** Problemas que impedem aplicar o plano (vazio = pode subir). */
export function planIssues(c: CharacterRecord, rules: SystemRules, plan: DhLevelUpPlan): string[] {
  const issues: string[] = [];
  const level = dhLevel(c) + 1;
  const max = dhMaxLevel(rules);
  if (max !== null && level > max) issues.push(`O nível máximo é ${max}.`);
  if (!advancementOptions(rules).length || dhTier(rules, level) === null) {
    issues.push('O pacote não traz as opções de avanço: atualize o pacote de Daggerheart.');
    return issues;
  }
  const slots = availableSlots(c, rules, level);
  const spent = plan.picks.reduce((s, p) => s + (slots.find((x) => x.tier === p.tier && x.option.id === p.option)?.option.cost ?? 1), 0);
  const want = dhChoicesPerLevel(rules);
  if (spent !== want) issues.push(`Escolha opções de avanço que somem ${want} marcações (escolhidas: ${spent}).`);
  const count: Record<string, number> = {};
  const mcDomain = plan.picks.find((p) => p.option === 'multiclasse')?.mcDomain;
  const attrsFree = new Set(unmarkedAttributes(c, rules, level));
  for (const p of plan.picks) {
    const slot = slots.find((x) => x.tier === p.tier && x.option.id === p.option);
    const k = `${p.tier}:${p.option}`;
    count[k] = (count[k] ?? 0) + 1;
    if (!slot || slot.blocked || count[k]! > slot.free) {
      issues.push(`Não há espaço livre em "${slot?.option.label ?? p.option}" (${p.tier}º patamar).`);
      continue;
    }
    if (p.option === 'atributos') {
      const a = p.attrs ?? [];
      if (a.length !== 2 || a[0] === a[1] || !a.every((x) => attrsFree.has(x))) issues.push('Escolha dois atributos desmarcados.');
      for (const x of a) attrsFree.delete(x);
    }
    if (p.option === 'experiencias') {
      const e = p.exps ?? [];
      const have = (c.experiences ?? []).length;
      if (e.length !== Math.min(2, have) || new Set(e).size !== e.length) issues.push('Escolha duas Experiências.');
    }
    if (p.option === 'carta') {
      const max = tierCardMax(rules, p.tier, level);
      if (!p.card) issues.push('Escolha a carta de domínio do avanço.');
      else if (!cardOptions(c, rules, max, mcDomain).some((rc) => rc.uid === p.card)) issues.push(`A carta extra do ${p.tier}º patamar vai até o nível ${max}.`);
    }
    if (p.option === 'multiclasse' && (!p.mcClass || !p.mcDomain || !p.mcSubclass)) issues.push('Escolha a classe, o domínio e a subclasse da multiclasse.');
  }
  if (isAchievementLevel(rules, level) && !plan.newExperience?.trim()) issues.push('Dê um nome à Experiência nova da conquista.');
  if (!plan.card) issues.push('Escolha a carta de domínio do nível.');
  const cards = [plan.card, ...plan.picks.map((p) => p.card)].filter(Boolean);
  if (new Set(cards).size !== cards.length) issues.push('A mesma carta foi escolhida duas vezes.');
  if (plan.swapFrom && !plan.swapTo) issues.push('Escolha a carta que entra na troca.');
  return issues;
}

/** Aplica o plano: devolve as mudanças do personagem e o resumo para o histórico. */
export function applyDhLevelUp(c: CharacterRecord, rules: SystemRules, plan: DhLevelUpPlan): { patch: Partial<CharacterRecord>; summary: string } {
  const level = dhLevel(c) + 1;
  const tier = dhTier(rules, level)!;
  const source = `Avanço (nível ${level})`;
  const choices: Record<string, string[]> = { ...(c.choices ?? {}) };
  const attributeBonuses = { ...c.attributeBonuses };
  const modifiers = [...c.modifiers];
  let experiences = [...(c.experiences ?? [])];
  const abilities: CharacterAbility[] = [...c.abilities];
  const done: string[] = [];
  const cardAbility = (uid: string): CharacterAbility | null => {
    const rc = rules.contents.find((x) => x.uid === uid);
    if (!rc) return null;
    const f = rc.data.mechanics?.fields ?? {};
    return { id: createId(), uid: rc.uid, name: rc.title, source: `Carta de domínio (${String(f.dominio ?? '')})`, level: Number(f.nivel) || 1 };
  };

  // Conquistas: Experiência nova com o valor inicial; marcações de atributos apagadas.
  if (isAchievementLevel(rules, level)) {
    const value = Number(rules.formulas.experienciaValor) || 2;
    experiences.push({ id: createId(), name: plan.newExperience!.trim(), value });
    choices[ATTR_MARKS] = [];
    done.push(`Experiência "${plan.newExperience!.trim()}" +${value}`);
  }

  for (const p of plan.picks) {
    choices[MARKS(p.tier)] = [...(choices[MARKS(p.tier)] ?? []), p.option];
    switch (p.option) {
      case 'atributos':
        for (const a of p.attrs ?? []) attributeBonuses[a] = (attributeBonuses[a] ?? 0) + 1;
        choices[ATTR_MARKS] = [...(choices[ATTR_MARKS] ?? []), ...(p.attrs ?? [])];
        done.push(`+1 em ${(p.attrs ?? []).map((a) => DH_ATTRS.find((x) => x.id === a)?.label ?? a).join(' e ')}`);
        break;
      case 'pv':
      case 'pf':
      case 'evasao':
      case 'proficiencia': {
        const target = { pv: 'pvMax', pf: 'fadigaMax', evasao: 'evasao', proficiencia: 'proficiencia' }[p.option];
        modifiers.push({ id: createId(), target, op: 'add', value: '1', source });
        done.push({ pv: '+1 PV', pf: '+1 PF', evasao: '+1 Evasão', proficiencia: '+1 Proficiência' }[p.option]);
        break;
      }
      case 'experiencias':
        experiences = experiences.map((x) => ((p.exps ?? []).includes(x.id) ? { ...x, value: x.value + 1 } : x));
        done.push('+1 em duas Experiências');
        break;
      case 'carta': {
        const a = p.card ? cardAbility(p.card) : null;
        if (a) {
          abilities.push(a);
          done.push(`carta ${a.name}`);
        }
        break;
      }
      case 'subclasse': {
        const next = nextSubclassCard(c, rules);
        if (next) {
          abilities.push({ id: createId(), uid: next.classUid, name: `${next.subclass}: ${next.title}`, source: 'Subclasse', level, notes: next.content });
          choices[SUBCLASS_TAKEN] = [...(choices[SUBCLASS_TAKEN] ?? []), next.title];
          done.push(`${next.subclass}: ${next.title}`);
        }
        break;
      }
      case 'multiclasse': {
        const cls = findContent(rules, p.mcClass!);
        const sub = subclassDetails(cls?.data).find((x) => x.name === p.mcSubclass);
        choices[MULTICLASS] = [p.mcClass!, p.mcDomain!, p.mcSubclass!];
        if (cls) abilities.push({ id: createId(), uid: cls.uid, name: `Multiclasse: ${cls.title}`, source: `Multiclasse (domínio ${p.mcDomain})`, level });
        if (cls && sub) abilities.push({ id: createId(), uid: cls.uid, name: `${sub.name}: ${sub.foundation.map((f) => f.title).join(', ') || 'carta fundamental'}`, source: 'Subclasse (multiclasse)', level, notes: sub.foundation.map((f) => f.content).join('\n\n') });
        done.push(`multiclasse ${cls?.title ?? ''} (${p.mcDomain})`);
        break;
      }
    }
  }

  // Carta do nível e troca opcional.
  const card = plan.card ? cardAbility(plan.card) : null;
  if (card) abilities.push(card);
  let swapped = '';
  if (plan.swapFrom && plan.swapTo) {
    const i = abilities.findIndex((a) => a.id === plan.swapFrom);
    const inc = cardAbility(plan.swapTo);
    if (i >= 0 && inc) {
      swapped = `, trocou ${abilities[i]!.name} por ${inc.name}`;
      abilities.splice(i, 1, inc);
    }
  }

  // Mão cheia (5 cartas ativas): as cartas novas que passarem do limite vão para a reserva.
  const added = abilities.filter((a) => !c.abilities.some((x) => x.id === a.id) && isDomainCard(rules, a.uid) && !isDomainCard(rules, a.uid)!.mechanics?.fields?.foraDoLimite);
  const over = Math.max(0, domainCardState({ ...c, abilities, choices }, rules, false, 1).hand - HAND_MAX);
  const reserved = over ? added.slice(-over) : [];
  if (reserved.length) choices[RESERVE] = [...(choices[RESERVE] ?? []), ...reserved.map((a) => a.id)];

  const classes = c.classes.map((x, i) => (i === 0 ? { ...x, levels: x.levels + 1 } : x));
  const next = { ...c, classes, level, choices, attributeBonuses, modifiers, experiences, abilities };
  // PV e PF novos entram livres.
  const before = computeDhSheet(c, rules);
  const after = computeDhSheet(next, rules);
  const resources = { ...c.resources };
  for (const r of after.resources) {
    const b = before.resources.find((x) => x.id === r.id);
    const st = resources[r.id];
    if (st && b && r.max > b.max) resources[r.id] = { ...st, current: st.current + (r.max - b.max) };
  }

  const summary = `Subiu para o nível ${level} (${tier}º patamar): ${[...done, card ? `carta ${card.name}` : ''].filter(Boolean).join('; ')}${swapped}${reserved.length ? ` (mão cheia: ${reserved.map((a) => a.name).join(', ')} na reserva)` : ''}`;
  return { patch: { classes, level, choices, attributeBonuses, modifiers, experiences, abilities, resources }, summary };
}

/** Rótulo curto de cada opção para os botões. */
export const OPTION_SHORT: Record<string, string> = {
  atributos: '+1 em dois atributos',
  pv: '+1 PV',
  pf: '+1 PF',
  experiencias: '+1 em duas Experiências',
  carta: 'Carta de domínio extra',
  evasao: '+1 Evasão',
  subclasse: 'Carta de subclasse aprimorada',
  proficiencia: '+1 Proficiência',
  multiclasse: 'Multiclasse',
};

/** Domínios de outra classe que o personagem ainda não tem. */
export function multiclassDomains(c: CharacterRecord, rules: SystemRules, classUid: string): string[] {
  const own = new Set(classDomains(c.classes[0] ? findContent(rules, c.classes[0].uid)?.data : undefined).map(normalizeSearch));
  return classDomains(findContent(rules, classUid)?.data).filter((d) => !own.has(normalizeSearch(d)));
}
