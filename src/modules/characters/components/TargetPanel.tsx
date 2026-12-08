/**
 * Ataque contra o alvo: Defesa, RD, cobertura, camuflagem e situações da Tabela 5-3; acerto, crítico, dano depois da
 * RD e empurrão. Golpes, ataques e usos de ataque extra passam por aqui quando o painel está aberto.
 */
import type { RollResult } from '@/core/rules-engine';
import type { CharacterRecord } from '@/core/characters/types';
import type { ComputedSheet, SheetAttack, SheetStrike, SystemAdapter } from '@/systems/types';
import {
  critExtraFormula,
  missChance,
  newTarget,
  NO_ATTACKER,
  resolveAttack,
  type AttackerState,
  type Camouflage,
  type TargetOutcome,
  type TargetState,
} from '@/systems/tormenta20/targeting';
import { Button, Checkbox, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import s from '../characters.module.css';

export interface TargetResult {
  label: string;
  natural: number;
  total: number;
  damage: number;
  critExtra: number;
  outcomes: TargetOutcome[];
  notes: string[];
}

export interface TargetingData {
  open: boolean;
  attacker: AttackerState;
  targets: TargetState[];
  /** Usos marcados como opção do próximo ataque (Romper Resistências…). */
  useOpts: string[];
  result?: TargetResult;
}

export interface Targeting {
  data: TargetingData;
  set: (f: (d: TargetingData) => TargetingData) => void;
}

export const initialTargeting = (): TargetingData => ({ open: false, attacker: NO_ATTACKER, targets: [newTarget(1)], useOpts: [] });

export interface AttackExtra {
  label?: string;
  advantage?: boolean;
  /** Bônus somado ao teste (Aparar: + nível). */
  bonus?: number;
  /** Só o teste de ataque, sem dano. */
  testOnly?: boolean;
  target?: SheetStrike['target'];
  /** PM e PV gastos junto (golpe, uso), num único registro. */
  cost?: number;
  lifeCost?: number;
  costLabel?: string;
  /** Situação ligada junto (uso que liga um bônus). */
  situation?: { key: string; label: string };
}

interface Deps {
  c: CharacterRecord;
  sheet: ComputedSheet;
  adapter: SystemAdapter;
  update: (patch: Partial<CharacterRecord>, summary: string) => Promise<void>;
  roll: (formula: string, label: string) => RollResult | undefined;
  targeting?: Targeting;
}

const kept = (r: RollResult | undefined) => r?.dice[0]?.kept[0] ?? 0;

/** Gasta PM/PV (e liga situação) num só registro do histórico. */
export async function spendTogether(d: Deps, extra: AttackExtra, more: { cost: number; label: string }[] = []): Promise<void> {
  const pm = d.sheet.resources.find((r) => r.id === d.adapter.character?.spellResource);
  const pv = d.sheet.damage ? d.sheet.resources.find((r) => r.id === d.sheet.damage!.resource) : undefined;
  const pmCost = (extra.cost ?? 0) + more.reduce((a, x) => a + x.cost, 0);
  const res = { ...d.c.resources };
  const parts: string[] = [];
  if (pm && pmCost) {
    res[pm.id] = { current: pm.current - pmCost, temp: pm.temp };
    parts.push(`−${pmCost} ${pm.label}`);
  }
  if (pv && extra.lifeCost) {
    res[pv.id] = { current: pv.current - extra.lifeCost, temp: pv.temp };
    parts.push(`−${extra.lifeCost} ${pv.label}`);
  }
  const patch: Partial<CharacterRecord> = {};
  if (parts.length) patch.resources = res;
  if (extra.situation) {
    patch.situations = { ...(d.c.situations ?? {}), [extra.situation.key]: Math.max(1, d.c.situations?.[extra.situation.key] ?? 0) };
    parts.push(`${extra.situation.label} ligada`);
  }
  if (!parts.length) return;
  const names = [extra.costLabel, ...more.map((x) => x.label)].filter(Boolean).join(' + ');
  await d.update(patch, `${names || 'Uso'}: ${parts.join(', ')}`);
}

/** Faz o ataque: com o painel aberto, resolve contra os alvos; fechado, rola teste e dano. */
export function useAttack(d: Deps) {
  return async (a: SheetAttack, extra: AttackExtra = {}) => {
    const t = d.targeting;
    const opts = t?.data.open ? (d.sheet.uses ?? []).filter((u) => u.effect === 'target' && t.data.useOpts.includes(u.key)) : [];
    await spendTogether(d, extra, opts.map((u) => ({ cost: u.options[0]!.cost, label: u.label })));
    const name = extra.label ?? a.name;
    const testDice = d.adapter.character?.testDice ?? '1d20';
    const dice = extra.advantage && testDice === '1d20' ? '2d20kh1' : testDice;
    const bonus = a.attack + (extra.bonus ?? 0);
    const att = d.roll(`${dice} + ${bonus}`, `Ataque: ${name}`);
    if (!t?.data.open || !att) {
      if (!extra.testOnly) d.roll(a.damage, `Dano: ${name}`);
      return;
    }
    const natural = kept(att);
    // Cabeçada: o oponente fica desprevenido contra este ataque.
    const targets = opts.some((u) => u.target?.flatFooted) ? t.data.targets.map((x) => ({ ...x, flatFooted: true })) : t.data.targets;
    const ignoreLight = !!extra.target?.ignoreLight;
    const melee = a.melee ?? true;
    const missRolls = targets.map((tg) => (missChance(t.data.attacker, tg, ignoreLight) ? (d.roll('1d10', `Chance de falha: ${tg.name}`)?.total ?? 10) : 10));
    const dmg = extra.testOnly ? 0 : (d.roll(a.damage, `Dano: ${name}`)?.total ?? 0);
    const threat = a.threat ?? 20;
    const critF = a.critDice && natural >= threat && !extra.testOnly ? critExtraFormula(a.critDice, a.multiplier ?? 2) : '';
    const critExtra = critF ? (d.roll(critF, `Crítico: ${name}`)?.total ?? 0) : 0;
    const ignoreRd = (extra.target?.ignoreRd ?? 0) + opts.reduce((x, u) => x + (u.target?.ignoreRd ?? 0), 0);
    const outcomes = resolveAttack({
      natural,
      total: att.total,
      threat,
      damage: dmg,
      critExtra,
      missRolls,
      attacker: t.data.attacker,
      targets,
      options: {
        melee,
        ignoreLight,
        ignoreRd,
        halfOnMiss: opts.some((u) => u.target?.halfOnMiss),
        perHit: opts.reduce((x, u) => x + (u.target?.perHit ?? 0), 0),
        push: !!extra.target?.push,
      },
    });
    const notes = [
      extra.testOnly ? 'só o teste' : '',
      ignoreLight ? 'ignora camuflagem e cobertura leves' : '',
      ignoreRd ? `ignora ${ignoreRd} de RD` : '',
      extra.target?.area || opts.some((u) => u.target?.area) ? 'um teste contra a Defesa de cada criatura' : '',
      ...opts.map((u) => u.label),
    ].filter(Boolean);
    t.set((x) => ({ ...x, useOpts: [], result: { label: name, natural, total: att.total, damage: dmg, critExtra, outcomes, notes } }));
  };
}

const ATTACKER_LABELS: [keyof AttackerState, string][] = [
  ['prone', 'Caído (−5)'],
  ['blind', 'Cego (50% de falha)'],
  ['high', 'Posição elevada (+2)'],
  ['flanking', 'Flanqueando (+2 corpo a corpo)'],
  ['invisible', 'Invisível (+5)'],
  ['dazzled', 'Ofuscado (−2)'],
];
const TARGET_FLAGS: [keyof Pick<TargetState, 'cover' | 'prone' | 'blind' | 'flatFooted'>, string][] = [
  ['cover', 'Cobertura leve (+5)'],
  ['prone', 'Caído'],
  ['blind', 'Cego (−5)'],
  ['flatFooted', 'Desprevenido (−5)'],
];
const CAMO: [Camouflage, string][] = [
  ['none', 'Sem camuflagem'],
  ['leve', 'Camuflagem leve (20%)'],
  ['total', 'Camuflagem total (50%)'],
];

const meters = (m: number) => `${String(m).replace('.', ',')}m`;

export function TargetPanel({ targeting, sheet, adapter }: { targeting: Targeting; sheet: ComputedSheet; adapter: SystemAdapter }) {
  const { data, set } = targeting;
  const pm = sheet.resources.find((r) => r.id === adapter.character?.spellResource);
  const targetUses = (sheet.uses ?? []).filter((u) => u.effect === 'target');
  const setTarget = (id: string, patch: Partial<TargetState>) => set((x) => ({ ...x, targets: x.targets.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Math.trunc(Number(v)));
  if (!data.open) {
    return (
      <div className={uiStyles.row}>
        <Button size="sm" icon="swords" onClick={() => set((x) => ({ ...x, open: true }))}>
          Contra o alvo
        </Button>
        <span className={uiStyles.muted}>Defesa, RD, cobertura e camuflagem do alvo.</span>
      </div>
    );
  }
  const r = data.result;
  return (
    <section className={s.strike} aria-label="Contra o alvo">
      <div className={uiStyles.row}>
        <strong>Contra o alvo</strong>
        <Button size="sm" variant="ghost" onClick={() => set((x) => ({ ...x, open: false, result: undefined }))}>
          Fechar
        </Button>
      </div>
      <div className={s.situations} role="group" aria-label="Você está">
        {ATTACKER_LABELS.map(([k, label]) => (
          <span key={k} className={cx(s.situation, data.attacker[k] && s.situationOn)}>
            <button type="button" className={s.situationBtn} aria-pressed={data.attacker[k]} onClick={() => set((x) => ({ ...x, attacker: { ...x.attacker, [k]: !x.attacker[k] } }))}>
              {label}
            </button>
          </span>
        ))}
      </div>
      {data.targets.map((t) => (
        <div key={t.id} className={s.dcRow} role="group" aria-label={t.name}>
          <div className={uiStyles.row}>
            <TextInput aria-label={`Nome de ${t.name}`} value={t.name} onChange={(e) => setTarget(t.id, { name: e.target.value })} style={{ maxWidth: '10rem' }} />
            <label className={s.inlineField}>
              <span>Defesa</span>
              <TextInput type="number" aria-label={`Defesa de ${t.name}`} value={String(t.defense)} onChange={(e) => setTarget(t.id, { defense: num(e.target.value) })} style={{ width: '4.5rem' }} />
            </label>
            <label className={s.inlineField}>
              <span>RD</span>
              <TextInput type="number" aria-label={`RD de ${t.name}`} value={String(t.rd)} onChange={(e) => setTarget(t.id, { rd: Math.max(0, num(e.target.value)) })} style={{ width: '4.5rem' }} />
            </label>
            <Select aria-label={`Camuflagem de ${t.name}`} value={t.camouflage} onChange={(e) => setTarget(t.id, { camouflage: e.target.value as Camouflage })}>
              {CAMO.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
            {data.targets.length > 1 && (
              <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => set((x) => ({ ...x, targets: x.targets.filter((y) => y.id !== t.id) }))}>
                Remover {t.name}
              </Button>
            )}
          </div>
          <div className={s.situations}>
            {TARGET_FLAGS.map(([k, label]) => (
              <span key={k} className={cx(s.situation, t[k] && s.situationOn)}>
                <button type="button" className={s.situationBtn} aria-pressed={t[k]} aria-label={`${t.name}: ${label}`} onClick={() => setTarget(t.id, { [k]: !t[k] })}>
                  {label}
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}
      <div className={uiStyles.row}>
        <Button
          size="sm"
          icon="plus"
          onClick={() => set((x) => ({ ...x, targets: [...x.targets, newTarget(Math.max(0, ...x.targets.map((y) => Number(y.id.replace(/\D/g, '')) || 0)) + 1)] }))}
        >
          Outro alvo
        </Button>
        <span className={uiStyles.muted}>Use os botões “Atacar” dos ataques e golpes.</span>
      </div>
      {targetUses.length > 0 && (
        <div className={s.chips} role="group" aria-label="Opções do próximo ataque">
          {targetUses.map((u) => (
            <Checkbox
              key={u.key}
              label={`${u.label} (${u.options[0]!.cost} ${pm?.id.toUpperCase() ?? 'PM'})`}
              checked={data.useOpts.includes(u.key)}
              onChange={(e) => set((x) => ({ ...x, useOpts: e.target.checked ? [...x.useOpts, u.key] : x.useOpts.filter((k) => k !== u.key) }))}
            />
          ))}
        </div>
      )}
      {r && (
        <div aria-label="Resultado contra o alvo" role="status">
          <p>
            <strong>{r.label}</strong>: d20 = {r.natural}, ataque {r.total}
            {r.damage ? `, dano ${r.damage}` : ''}
            {r.critExtra ? ` (+${r.critExtra} no crítico)` : ''}
            {r.notes.length ? <span className={uiStyles.muted}> — {r.notes.join('; ')}</span> : null}
          </p>
          <ul className={s.featureList}>
            {r.outcomes.map((o) => (
              <li key={o.id}>
                {o.name} (Defesa {o.defense}, ataque {o.attack}):{' '}
                {o.hit ? <strong>{o.crit ? 'crítico!' : 'acertou'}</strong> : 'errou'}
                {o.note ? ` (${o.note})` : ''}
                {o.raw > 0 ? ` — ${o.damage} de dano${o.rd ? ` (${o.raw} − RD ${o.rd})` : ''}${!o.hit ? ' (metade, errou)' : ''}` : ''}
                {o.push ? `; empurra ${meters(o.push)}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
