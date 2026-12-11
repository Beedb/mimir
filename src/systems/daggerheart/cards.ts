/**
 * Cartas de domínio na ficha do Daggerheart: mão e reserva ("Mão e Reserva",
 * Mecânicas principais) e os efeitos numéricos que o pacote transcreve em cada
 * carta (mechanics.modifiers e campos). Guardado no personagem:
 * - choices['dh.reserva'] e choices['dh.reservaPermanente']: ids das habilidades;
 * - choices['dh.carta.<id>']: opções marcadas na carta (ou "aplicado");
 * - situations['uso.<id>'] (usada neste descanso) e situations['marcadores.<id>'].
 */
import type { CharacterRecord } from '@/core/characters/types';
import { findContent, type SystemRules } from '@/core/characters/systemRules';
import { evaluateBoolean, evaluateNumber, type EvalContext, type Modifier } from '@/core/rules-engine';
import type { Entry } from '@/core/packages/schema';
import { normalizeSearch } from '@/shared/utilities/ids';
import type { SheetDomainCard, SheetIssue, SheetSituation } from '../types';

export const HAND_MAX = 5;
export const RESERVE = 'dh.reserva';
export const PERMANENT = 'dh.reservaPermanente';
export const cardChoiceKey = (abilityId: string) => `dh.carta.${abilityId}`;
export const usedKey = (abilityId: string) => `uso.${abilityId}`;
export const markersKey = (abilityId: string) => `marcadores.${abilityId}`;

const TARGET_LABELS: Record<string, string> = {
  evasao: 'Evasão',
  proficiencia: 'Proficiência',
  limiarMaior: 'limiar maior',
  limiarGrave: 'limiar grave',
  armaduraMax: 'Armadura',
  pvMax: 'PV',
  fadigaMax: 'PF',
  ataque: 'testes de ataque',
  dano: 'rolagens de dano',
  proficienciaDano: 'Proficiência nas rolagens de dano',
  conjuracao: 'testes de conjuração',
};

/** Chave do domínio nas condições ("Lâmina" → "lamina", "Meia-noite" → "meia_noite"). */
export const domainKey = (name: string) => normalizeSearch(name).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const pair = (raw: string) => {
  const [key, ...rest] = raw.split('|');
  return { key: key!.trim(), label: rest.join('|').trim() || key!.trim() };
};

export interface DomainCardState {
  cards: SheetDomainCard[];
  hand: number;
  situations: SheetSituation[];
  /** Bônus por atributo (já com as condições avaliadas). */
  attributes: Record<string, number>;
  /** Modificadores dos valores derivados (sem condição: já avaliadas aqui). */
  derived: Modifier[];
  ataque: number;
  dano: number;
  proficienciaDano: number;
  conjuracao: Modifier[];
  issues: SheetIssue[];
}

export function isDomainCard(rules: SystemRules, uid: string | undefined): Entry | undefined {
  if (!uid) return undefined;
  const e = findContent(rules, uid)?.data;
  return e?.type === 'carta-dominio' ? e : undefined;
}

export function domainCardState(c: CharacterRecord, rules: SystemRules, hasArmor: boolean, fatigueFree: number): DomainCardState {
  const reserve = new Set(c.choices?.[RESERVE] ?? []);
  const permanent = new Set(c.choices?.[PERMANENT] ?? []);
  const owned = c.abilities.flatMap((a) => {
    const e = isDomainCard(rules, a.uid);
    return e ? [{ a, e, f: (e.mechanics?.fields ?? {}) as Record<string, unknown> }] : [];
  });
  const inHand = (id: string, f: Record<string, unknown>) => !!f.foraDoLimite || (!reserve.has(id) && !permanent.has(id));

  // Cartas de cada domínio na mão (Dom Arcano e semelhantes: "4 ou mais cartas […] na sua mão").
  const dominio: Record<string, number> = {};
  for (const { a, f } of owned) {
    const k = domainKey(String(f.dominio ?? ''));
    dominio[k] ??= 0;
    if (inHand(a.id, f)) dominio[k]++;
  }

  const situations: SheetSituation[] = [];
  for (const { a, e, f } of owned) {
    if (!inHand(a.id, f)) continue;
    for (const raw of strList(f.situacoes)) {
      const { key, label } = pair(raw);
      if (situations.some((s) => s.key === key)) continue;
      situations.push({ key, label, max: 1, value: Math.max(0, Math.min(1, Math.floor(c.situations?.[key] ?? 0))), source: e.title });
    }
  }
  const situacao = Object.fromEntries(situations.map((s) => [s.key, s.value]));

  const out: DomainCardState = { cards: [], hand: 0, situations, attributes: {}, derived: [], ataque: 0, dano: 0, proficienciaDano: 0, conjuracao: [], issues: [] };
  for (const { a, e, f } of owned) {
    const hand = inHand(a.id, f);
    if (hand && !f.foraDoLimite) out.hand++;
    const picked = new Set(c.choices?.[cardChoiceKey(a.id)] ?? []);
    const choices = strList(f.escolhas).map(pair).map((o) => ({ ...o, on: picked.has(o.key) }));
    const ctx: EvalContext = {
      dominio,
      situacao,
      escolha: Object.fromEntries(choices.map((o) => [o.key, o.on ? 1 : 0])),
      equipamento: { temArmadura: hasArmor },
      fadiga: { livres: fatigueFree },
    };
    const applies = hand || !!f.permanente;
    const effects: SheetDomainCard['effects'] = [];
    for (const m of e.mechanics?.modifiers ?? []) {
      let active = false;
      let value = 0;
      try {
        active = applies && (!m.condition || evaluateBoolean(m.condition, ctx, { missing: 'zero' }));
        value = evaluateNumber(m.value, ctx, { missing: 'zero' });
      } catch {
        continue;
      }
      const attr = m.target.startsWith('atributos.') ? m.target.slice(10) : undefined;
      const what = attr ? attr.toUpperCase() : (TARGET_LABELS[m.target] ?? m.target);
      const dom = m.condition?.match(/dominio\.(\w+)\s*>=\s*(\d+)/);
      const hint = dom ? `${dominio[dom[1]!] ?? 0}/${dom[2]} cartas do domínio na mão` : undefined;
      const label = `${value >= 0 ? '+' : '–'}${Math.abs(value)} ${what}`;
      // Efeitos de escolha só aparecem quando a opção foi marcada (as opções já estão na carta).
      if (/escolha\./.test(m.condition ?? '') && !active) continue;
      if (!effects.some((x) => x.label === label)) effects.push({ label, active, ...(hint ? { hint } : {}) });
      if (!active) continue;
      if (attr) out.attributes[attr] = (out.attributes[attr] ?? 0) + value;
      else if (m.target === 'ataque') out.ataque += value;
      else if (m.target === 'dano') out.dano += value;
      else if (m.target === 'proficienciaDano') out.proficienciaDano += value;
      else if (m.target === 'conjuracao') out.conjuracao.push({ target: 'conjuracao', op: 'add', value: String(value), source: e.title });
      else out.derived.push({ target: m.target, op: m.op, value: String(value), source: e.title });
    }
    const costs = strList(f.custos).flatMap((raw) => {
      const [resource, n] = raw.split('|');
      const amount = Number(n);
      return resource && amount > 0 ? [{ resource, amount }] : [];
    });
    const choiceCount = Number(f.escolhasQtd) || undefined;
    out.cards.push({
      abilityId: a.id,
      uid: a.uid,
      name: e.title,
      domain: String(f.dominio ?? ''),
      level: Number(f.nivel) || 0,
      kind: String(f.tipoCarta ?? ''),
      swapCost: Number(f.custoRecordar) || 0,
      inHand: hand,
      permanentReserve: permanent.has(a.id),
      goesToPermanentReserve: !!f.reservaPermanente,
      outsideLimit: !!f.foraDoLimite,
      costs,
      ...(typeof f.porDescanso === 'string' ? { perRest: f.porDescanso } : {}),
      used: (c.situations?.[usedKey(a.id)] ?? 0) > 0,
      ...(f.marcadores ? { markers: Math.max(0, Math.floor(c.situations?.[markersKey(a.id)] ?? 0)) } : {}),
      ...(choices.length ? { choices, choiceCount } : {}),
      ...(f.experiencias ? { experiences: { applied: picked.has('aplicado') } } : {}),
      effects,
    });
    if (choiceCount && choices.filter((o) => o.on).length !== choiceCount)
      out.issues.push({ id: `carta-escolhas:${a.id}`, state: 'warning', message: `${e.title}: escolha ${choiceCount} benefício${choiceCount > 1 ? 's' : ''} na carta.` });
  }
  out.cards.sort((x, y) => Number(y.inHand) - Number(x.inHand) || x.level - y.level || x.name.localeCompare(y.name, 'pt-BR'));
  if (out.hand > HAND_MAX)
    out.issues.push({ id: 'mao-cheia', state: 'warning', message: `A mão tem ${out.hand} cartas de domínio; o limite é ${HAND_MAX}. Mande as outras para a reserva.` });
  return out;
}
