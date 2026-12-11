/**
 * Blocos da ficha. Cada bloco lê o personagem e a ficha calculada e grava
 * alterações pelo `update` (sempre com resumo para o histórico).
 */
import { finalSpellCost } from '@/systems/spellCost';
import { DAMAGE_TYPES, damageTaken, type DamageSave } from '@/systems/damage';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import type { SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord, InventoryItem } from '@/core/characters/types';
import type { ComputedSheet, SystemAdapter } from '@/systems/types';
import { Badge, Button, Checkbox, Dialog, Markdown, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { createId, normalizeSearch, nowIso } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import { abilityFromContent, customItem, itemFromContent, spellFromContent } from '../helpers';
import { signed } from '../useCharacterData';
import { CommitInput, CommitTextArea } from './Commit';
import { ContentPickerDialog } from './ContentPicker';
import { DhCards } from './DhCards';
import { IssueList } from './IssueList';
import { spendTogether, TargetPanel, useAttack, type Targeting } from './TargetPanel';
import { RANGE_METERS } from '@/systems/tormenta20/targeting';
import type { RollResult } from '@/core/rules-engine';
import s from '../characters.module.css';

export interface BlockProps {
  c: CharacterRecord;
  sheet: ComputedSheet;
  rules: SystemRules;
  adapter: SystemAdapter;
  update: (patch: Partial<CharacterRecord>, summary: string) => Promise<void>;
  roll: (formula: string, label: string) => RollResult | undefined;
  /** Rola de novo a última rolagem (best: fica com o melhor dos dois resultados). */
  reroll?: (best: boolean, label: string) => void;
  /** Painel "Contra o alvo" (compartilhado entre os blocos). */
  targeting?: Targeting;
}

const subjectLink = (system: string, uid?: string) => (uid ? `/regras/${system}/assunto/${encodeURIComponent(uid)}` : undefined);

const SAVE_LABELS: Record<DamageSave, string> = {
  none: 'Sem teste de resistência',
  reflexosPassou: 'Passou em Reflexos (metade)',
  reflexosFalhou: 'Falhou em Reflexos',
  outroPassou: 'Passou em outro teste (metade)',
};

function NameLink({ system, uid, children }: { system: string; uid?: string; children: ReactNode }) {
  const to = subjectLink(system, uid);
  return to ? <Link to={to}>{children}</Link> : <>{children}</>;
}

// ---------- Identidade ----------

export function IdentityBlock({ c, sheet, update, adapter }: BlockProps) {
  const labels = adapter.character?.labels ?? {};
  const [milestone, setMilestone] = useState('');
  return (
    <div className={s.identity}>
      <div className={s.formGrid}>
        <label className={s.inlineField}>
          <span>Nome</span>
          <CommitInput value={c.name} onCommit={(v) => update({ name: v }, `Nome alterado para "${v}"`)} />
        </label>
        <label className={s.inlineField}>
          <span>Jogador</span>
          <CommitInput value={c.player ?? ''} onCommit={(v) => update({ player: v }, 'Jogador alterado')} />
        </label>
        <div className={s.inlineField}>
          <span>{labels.race ?? 'Raça'}</span>
          <strong>
            <NameLink system={c.system} uid={c.race?.uid}>
              {c.race?.name ?? '—'}
            </NameLink>
          </strong>
        </div>
        <div className={s.inlineField}>
          <span>Classe(s)</span>
          <strong>
            {c.classes.length
              ? c.classes.map((cl, i) => (
                  <span key={cl.uid}>
                    {i > 0 && ' / '}
                    <NameLink system={c.system} uid={cl.uid}>
                      {cl.name}
                    </NameLink>{' '}
                    {cl.levels}
                  </span>
                ))
              : '—'}
          </strong>
        </div>
        {labels.subclass && (
          <div className={s.inlineField}>
            <span>{labels.subclass}</span>
            <strong>
              <NameLink system={c.system} uid={c.subclass?.uid}>
                {c.subclass?.name ?? '—'}
              </NameLink>
            </strong>
          </div>
        )}
        <div className={s.inlineField}>
          <span>{labels.origin ?? 'Origem'}</span>
          <strong>
            <NameLink system={c.system} uid={c.origin?.uid}>
              {c.origin?.name ?? '—'}
            </NameLink>
          </strong>
        </div>
        {labels.deity !== null && (
          <div className={s.inlineField}>
            <span>{labels.deity ?? 'Divindade'}</span>
            <strong>
              <NameLink system={c.system} uid={c.deity?.uid}>
                {c.deity?.name ?? '—'}
              </NameLink>
            </strong>
          </div>
        )}
        <div className={s.inlineField}>
          <span>Nível</span>
          <strong>{c.level}</strong>
        </div>
        <label className={s.inlineField}>
          <span>Progressão</span>
          <Select value={c.progression} onChange={(e) => update({ progression: e.target.value as CharacterRecord['progression'] }, 'Tipo de progressão alterado')}>
            <option value="nivel">Por nível</option>
            <option value="xp">Por experiência</option>
            <option value="marcos">Por marcos</option>
          </Select>
        </label>
        {c.progression === 'xp' && (
          <label className={s.inlineField}>
            <span>Experiência{sheet.nextLevelXp !== null ? ` (próximo nível: ${sheet.nextLevelXp})` : ''}</span>
            <CommitInput numeric value={c.xp} onCommit={(v) => update({ xp: Number(v) || 0 }, `XP alterado para ${Number(v) || 0}`)} />
            {sheet.levelByXp !== null && sheet.levelByXp > c.level && <Badge tone="accent">XP suficiente para o nível {sheet.levelByXp}</Badge>}
          </label>
        )}
      </div>
      {c.progression === 'marcos' && (
        <div className={s.milestones}>
          <strong>Marcos</strong>
          <ul>
            {c.milestones.map((m) => (
              <li key={m.id}>
                {m.text}{' '}
                <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => update({ milestones: c.milestones.filter((x) => x.id !== m.id) }, 'Marco removido')}>
                  Remover marco
                </Button>
              </li>
            ))}
          </ul>
          <form
            className={uiStyles.row}
            onSubmit={(e) => {
              e.preventDefault();
              if (!milestone.trim()) return;
              void update({ milestones: [...c.milestones, { id: createId(), text: milestone.trim(), at: nowIso() }] }, `Marco: ${milestone.trim()}`);
              setMilestone('');
            }}
          >
            <TextInput aria-label="Novo marco" placeholder="Marco alcançado" value={milestone} onChange={(e) => setMilestone(e.target.value)} />
            <Button type="submit" size="sm" icon="plus">
              Registrar
            </Button>
          </form>
        </div>
      )}
      {c.concept && <p className={s.concept}>{c.concept}</p>}
    </div>
  );
}

// ---------- Valores derivados (coluna lateral) ----------

export function DerivedStats({ sheet, adapter }: BlockProps) {
  const derived = adapter.derivedKeys.filter((k) => k.key in sheet.derived.values && !['pvMax', 'pmMax', 'meioNivel'].includes(k.key));
  if (!derived.length) return null;
  return (
    <section className={s.sideSection} aria-label="Valores">
      <h2 className={s.sideTitle}>Valores</h2>
      <div className={s.statRow}>
        {derived.map((k) => {
          const b = sheet.derived.breakdown[k.key];
          const title = b ? `Base ${b.base}${b.modifiers.map((m) => `, ${m.source ?? ''} ${m.op} ${m.value}`).join('')}${b.overridden ? ' (valor manual)' : ''}` : undefined;
          return (
            <div key={k.key} className={cx(s.stat, b?.overridden && s.statOverridden)} title={title}>
              <span className={s.statLabel}>{k.label}</span>
              <span className={s.statValue}>{sheet.derived.values[k.key]}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------- Atributos ----------

/** Radar dos atributos: escala do menor valor (no mínimo −1) ao maior (no mínimo +2). */
function AttributeRadar({ attrs }: { attrs: ComputedSheet['attributes'] }) {
  const n = attrs.length;
  const totals = attrs.map((a) => a.total);
  const lo = Math.min(-1, ...totals);
  const hi = Math.max(lo + 3, ...totals);
  const cxr = 150;
  const cyr = 140;
  const R = 100;
  const pt = (r: number, i: number) => {
    const ang = (-90 + (360 / n) * i) * (Math.PI / 180);
    return [cxr + r * Math.cos(ang), cyr + r * Math.sin(ang)] as const;
  };
  const ring = (f: number) => attrs.map((_, i) => pt(R * f, i).join(',')).join(' ');
  const vals = attrs.map((a, i) => pt(Math.max(R * 0.08, ((a.total - lo) / (hi - lo)) * R), i));
  return (
    <svg className={s.radar} viewBox="0 0 300 280" role="img" aria-label={`Atributos: ${attrs.map((a) => `${a.abbr} ${signed(a.total)}`).join(', ')}`}>
      <g className={s.radarGrid}>
        {[1, 2 / 3, 1 / 3].map((f) => (
          <polygon key={f} points={ring(f)} />
        ))}
        {attrs.map((a, i) => {
          const [x, y] = pt(R, i);
          return <line key={a.id} x1={cxr} y1={cyr} x2={x} y2={y} />;
        })}
      </g>
      <polygon className={s.radarShape} points={vals.map((v) => v.join(',')).join(' ')} />
      {vals.map(([x, y], i) => (
        <circle key={attrs[i]!.id} className={s.radarDot} cx={x} cy={y} r={3.5} />
      ))}
      {attrs.map((a, i) => {
        const [x, y] = pt(R + 22, i);
        return (
          <text key={a.id} className={s.radarLabel} x={x} y={y + 4} textAnchor="middle">
            {a.abbr} {signed(a.total)}
          </text>
        );
      })}
    </svg>
  );
}

export function AttributesBlock({ sheet, roll, update, c, adapter }: BlockProps) {
  const dice = adapter.character?.testDice ?? '1d20';
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className={s.attrLayout}>
      {sheet.attributes.length >= 3 && <AttributeRadar attrs={sheet.attributes} />}
      <div className={s.attrGrid}>
        {sheet.attributes.map((a) => (
          <div key={a.id} className={s.attr}>
            <button type="button" className={s.attrBtn} onClick={() => roll(`${dice} + ${a.total}`, `Teste de ${a.label}`)} title={`Rolar ${a.label}`}>
              <span className={s.attrName}>{a.label}</span>
              <span className={s.attrValue}>{signed(a.total)}</span>
              <span className={s.attrBase}>
                base {signed(a.base)}
                {a.bonus ? ` · bônus ${signed(a.bonus)}` : ''}
              </span>
            </button>
            {editing && (
              <div className={s.attrEdit}>
                <CommitInput
                  numeric
                  aria-label={`${a.label} base`}
                  className={s.numInput}
                  value={a.base}
                  onCommit={(v) => update({ baseAttributes: { ...c.baseAttributes, [a.id]: Number(v) || 0 } }, `${a.label} base: ${Number(v) || 0}`)}
                />
                <CommitInput
                  numeric
                  aria-label={`${a.label} bônus`}
                  className={s.numInput}
                  value={a.bonus}
                  onCommit={(v) => update({ attributeBonuses: { ...c.attributeBonuses, [a.id]: Number(v) || 0 } }, `${a.label} bônus: ${Number(v) || 0}`)}
                />
              </div>
            )}
          </div>
        ))}
      </div>
      </div>
      <button type="button" className={s.textAction} onClick={() => setEditing(!editing)}>
        {editing ? 'Concluir edição' : 'Editar atributos'}
      </button>
    </>
  );
}

// ---------- Combate ----------

/** Recursos pequenos (Esperança, Armadura…) viram marcadores; PV e o recurso de dano ficam com barra. */
const showPips = (r: ComputedSheet['resources'][number], adapter: SystemAdapter) =>
  r.id !== 'pv' && r.id !== adapter.character?.spellResource && r.max > 0 && r.max <= 12;

export function CombatBlock({ c, sheet, adapter, update, roll, targeting }: BlockProps) {
  const confirm = useConfirm();
  const attackWith = useAttack({ c, sheet, adapter, update, roll, targeting });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [condition, setCondition] = useState('');

  const changeResource = async (id: string, delta: number, verb: string) => {
    const r = sheet.resources.find((x) => x.id === id);
    if (!r || !delta) return;
    let { current, temp } = r;
    if (delta < 0) {
      let dmg = -delta;
      const fromTemp = Math.min(temp, dmg);
      temp -= fromTemp;
      dmg -= fromTemp;
      current -= dmg;
      if (current <= 0 && r.current > 0) {
        const ok = await confirm({ title: `${r.label} chegarão a ${current}`, message: <p>Confirmar {verb.toLowerCase()} de {-delta}?</p>, confirmLabel: 'Confirmar', danger: true });
        if (!ok) return;
      }
    } else current = Math.min(r.max, current + delta);
    await update({ resources: { ...c.resources, [id]: { current, temp } } }, `${verb}: ${Math.abs(delta)} ${r.label} (${r.current} → ${current})`);
    setAmounts((a) => ({ ...a, [id]: '' }));
  };

  // Dano sofrido com teste de resistência, Evasão, metades (Durão), RD por tipo e imunidades.
  const dmg = sheet.damage;
  const [dmgOpts, setDmgOpts] = useState<{ type: string; save: DamageSave; halvers: string[] }>({ type: 'geral', save: 'none', halvers: [] });
  const pmRes = sheet.resources.find((x) => x.id === adapter.character?.spellResource);
  // Bloqueio com Escudo: RD extra contra este dano (soma na RD geral).
  const extraRd = (dmg?.reducers ?? []).filter((x) => dmgOpts.halvers.includes(x.key)).reduce((a, x) => a + x.rd, 0);
  const taken = (raw: number) =>
    dmg
      ? damageTaken({
          amount: raw,
          type: dmgOpts.type,
          save: dmgOpts.save,
          halvings: dmg.halvers.filter((h) => dmgOpts.halvers.includes(h.key)).length,
          evasion: dmg.evasion,
          rd: extraRd ? { ...dmg.rd, geral: (dmg.rd.geral ?? 0) + extraRd } : dmg.rd,
          immune: dmg.immune,
        })
      : raw;
  const rdFor = (t: string) => (!dmg || t === 'perdaVida' ? 0 : (dmg.rd.geral ?? 0) + (t !== 'geral' ? (dmg.rd[t] ?? 0) : 0));
  const applyDamage = async (raw: number) => {
    const r = sheet.resources.find((x) => x.id === dmg!.resource);
    if (!r || raw <= 0) return;
    const final = taken(raw);
    const used = [...dmg!.halvers, ...(dmg!.reducers ?? [])].filter((h) => dmgOpts.halvers.includes(h.key));
    const pmCost = used.reduce((a, h) => a + h.cost, 0);
    let { current, temp } = r;
    const fromTemp = Math.min(temp, final);
    temp -= fromTemp;
    current -= final - fromTemp;
    if (current <= 0 && r.current > 0) {
      const ok = await confirm({ title: `${r.label} chegarão a ${current}`, message: <p>Confirmar dano de {final}?</p>, confirmLabel: 'Confirmar', danger: true });
      if (!ok) return;
    }
    const res = { ...c.resources, [r.id]: { current, temp } };
    if (pmCost && pmRes) res[pmRes.id] = { current: pmRes.current - pmCost, temp: pmRes.temp };
    const type = DAMAGE_TYPES.find((t) => t.id === dmgOpts.type)?.label ?? dmgOpts.type;
    const notes = [dmgOpts.type !== 'geral' ? type : '', SAVE_LABELS[dmgOpts.save] && dmgOpts.save !== 'none' ? SAVE_LABELS[dmgOpts.save] : '', ...used.map((h) => `${h.label} (−${h.cost} ${pmRes?.label ?? 'PM'})`)].filter(Boolean);
    await update({ resources: res }, `Dano: ${final} ${r.label}${final !== raw || notes.length ? ` (${raw}${notes.length ? `; ${notes.join('; ')}` : ''})` : ''} (${r.current} → ${current})`);
    setAmounts((a) => ({ ...a, [r.id]: '' }));
    setDmgOpts((o) => ({ ...o, halvers: [] }));
  };

  const setSituation = (key: string, label: string, value: number) =>
    update({ situations: { ...(c.situations ?? {}), [key]: value } }, value ? `${label}: ligada${value > 1 ? ` (${value})` : ''}` : `${label}: desligada`);

  const setChoice = (ch: NonNullable<ComputedSheet['choices']>[number], value: string[]) =>
    update(
      { choices: { ...(c.choices ?? {}), [ch.key]: value } },
      `${ch.label}: ${value.map((v) => ch.options.find((o) => o.id === v)?.label ?? v).join(', ') || 'nenhuma'}`,
    );

  return (
    <div className={s.combat}>
      {(sheet.choices?.length ?? 0) > 0 && (
        <dl className={s.dcList} aria-label="Escolhas">
          {sheet.choices!.map((ch) => (
            <div key={ch.key} className={s.dcRow} title={ch.source}>
              <dt>{ch.label}</dt>
              <dd>
                {ch.max === 1 ? (
                  <Select aria-label={ch.label} value={ch.value[0] ?? ''} onChange={(e) => setChoice(ch, e.target.value ? [e.target.value] : [])}>
                    <option value="">—</option>
                    {ch.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className={s.situations} role="group" aria-label={`${ch.label} (até ${ch.max})`}>
                    {ch.options.map((o) => {
                      const on = ch.value.includes(o.id);
                      return (
                        <span key={o.id} className={cx(s.situation, on && s.situationOn)}>
                          <button
                            type="button"
                            className={s.situationBtn}
                            aria-pressed={on}
                            disabled={!on && ch.value.length >= ch.max}
                            onClick={() => setChoice(ch, on ? ch.value.filter((v) => v !== o.id) : [...ch.value, o.id])}
                          >
                            {o.label}
                          </button>
                        </span>
                      );
                    })}
                    <span className={uiStyles.muted}>
                      {ch.value.length}/{ch.max}
                    </span>
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {(sheet.situations?.length ?? 0) > 0 && (
        <div className={s.situations} role="group" aria-label="Situações">
          {sheet.situations!.map((st) => (
            <span key={st.key} className={cx(s.situation, st.value > 0 && s.situationOn)} title={st.source}>
              <button type="button" className={s.situationBtn} aria-pressed={st.value > 0} onClick={() => setSituation(st.key, st.label, st.value > 0 ? 0 : 1)}>
                {st.label}
              </button>
              {st.max > 1 && st.value > 0 && (
                <>
                  <button type="button" className={s.situationStep} aria-label={`Diminuir ${st.label}`} disabled={st.value <= 1} onClick={() => setSituation(st.key, st.label, st.value - 1)}>
                    −
                  </button>
                  <span aria-label={`Intensidade de ${st.label}`}>{st.value}</span>
                  <button type="button" className={s.situationStep} aria-label={`Aumentar ${st.label}`} disabled={st.value >= st.max} onClick={() => setSituation(st.key, st.label, st.value + 1)}>
                    +
                  </button>
                </>
              )}
            </span>
          ))}
        </div>
      )}
      {sheet.dcs && (
        <dl className={s.dcList} aria-label="Classes de dificuldade">
          <dt>CD dos efeitos</dt>
          <dd>
            {sheet.dcs.attributes.map((d) => (
              <span key={d.id} className={s.dcItem} title={`CD ${d.abbr}: 10 + metade do nível + ${d.abbr}`}>
                {d.abbr} <strong>{d.value}</strong>
              </span>
            ))}
          </dd>
          {sheet.maneuver !== undefined && (
            <div className={s.dcRow}>
              <dt>Teste de manobra</dt>
              <dd>
                <strong aria-label={`Teste de manobra: ${signed(sheet.maneuver)}`}>{signed(sheet.maneuver)}</strong>
              </dd>
            </div>
          )}
          {sheet.dcs.poison !== undefined && (
            <div className={s.dcRow}>
              <dt>CD dos venenos (Int)</dt>
              <dd>
                <strong>{sheet.dcs.poison}</strong>
              </dd>
            </div>
          )}
          {sheet.dcs.spells.map((d) => (
            <div key={d.classUid} className={s.dcRow}>
              <dt>CD das magias ({d.className})</dt>
              <dd>
                <strong aria-label={`CD das magias de ${d.className}: ${d.value}`}>{d.value}</strong>{' '}
                {d.options.length > 1 ? (
                  <Select
                    aria-label={`Atributo-chave de ${d.className}`}
                    value={d.attribute}
                    onChange={(e) => update({ keyAttributes: { ...(c.keyAttributes ?? {}), [d.classUid]: e.target.value } }, `Atributo-chave de ${d.className}: ${adapter.attributes?.find((a) => a.id === e.target.value)?.label ?? e.target.value}`)}
                  >
                    {d.options.map((o) => (
                      <option key={o} value={o}>
                        {adapter.attributes?.find((a) => a.id === o)?.label ?? o}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className={uiStyles.muted}>({adapter.attributes?.find((a) => a.id === d.attribute)?.abbr ?? d.attribute})</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {(sheet.resistances?.length ?? 0) > 0 && (
        <div>
          <strong>Resistências</strong>
          <div className={s.chips} aria-label="Resistências">
            {sheet.resistances!.map((r) => (
              <Badge key={r.key} tone="accent" title={r.sources.join(', ')}>
                {r.key.startsWith('imune') ? r.label : `${r.label} ${r.key.startsWith('rd') ? r.value : signed(r.value)}`}
              </Badge>
            ))}
          </div>
        </div>
      )}
      {(sheet.movements?.length ?? 0) > 0 && (
        <div>
          <strong>Deslocamentos especiais</strong>
          <div className={s.chips} aria-label="Deslocamentos especiais">
            {sheet.movements!.map((r) => (
              <Badge key={r.key} title={r.sources.join(', ')}>
                {r.label} {String(r.value).replace('.', ',')}m
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div className={s.resGrid}>
      {sheet.resources.map((r) => (
        <div key={r.id} className={cx(s.resource, dmg?.resource === r.id && s.resourceWide)}>
          <div className={s.resourceHead}>
            <strong>{r.label}</strong>
            <span className={s.resourceValue} aria-label={`${r.label}: ${r.current} de ${r.max}`}>
              {r.current} / {r.max}
              {r.temp > 0 && <Badge tone="accent">+{r.temp} temp.</Badge>}
            </span>
          </div>
          {showPips(r, adapter) && r.id !== dmg?.resource ? (
            <div className={s.pips} role="group" aria-label={`Marcar ${r.label}`}>
              {Array.from({ length: r.max }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className={cx(s.pip, i < r.current && s.pipOn)}
                  aria-label={`${r.label}: ${i + 1}`}
                  aria-pressed={i < r.current}
                  onClick={() => {
                    const next = i + 1 === r.current ? i : i + 1;
                    void update({ resources: { ...c.resources, [r.id]: { current: next, temp: r.temp } } }, `${r.label}: ${r.current} → ${next}`);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className={s.bar} aria-hidden="true">
              <span style={{ width: `${r.max > 0 ? Math.max(0, Math.min(100, (r.current / r.max) * 100)) : 0}%` }} />
            </div>
          )}
          <div className={s.resourceActions}>
            <TextInput
              type="number"
              min={0}
              className={s.numInput}
              aria-label={`Quantidade de ${r.label}`}
              value={amounts[r.id] ?? ''}
              onChange={(e) => setAmounts({ ...amounts, [r.id]: e.target.value })}
            />
            <Button
              size="sm"
              variant="danger"
              onClick={() => (dmg?.resource === r.id ? applyDamage(Number(amounts[r.id]) || 0) : changeResource(r.id, -(Number(amounts[r.id]) || 0), r.id === 'pv' ? 'Dano' : 'Gasto'))}
            >
              {r.id === 'pv' ? 'Dano' : 'Gastar'}
            </Button>
            <Button size="sm" onClick={() => changeResource(r.id, Number(amounts[r.id]) || 0, r.id === 'pv' ? 'Cura' : 'Recuperação')}>
              {r.id === 'pv' ? 'Curar' : 'Recuperar'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => update({ resources: { ...c.resources, [r.id]: { current: r.current, temp: r.temp + (Number(amounts[r.id]) || 0) } } }, `+${Number(amounts[r.id]) || 0} ${r.label} temporários`)}
            >
              Temporário
            </Button>
            <Button size="sm" variant="ghost" onClick={() => update({ resources: { ...c.resources, [r.id]: { current: r.max, temp: 0 } } }, `${r.label} restaurados`)}>
              Restaurar
            </Button>
          </div>
          {dmg?.resource === r.id && (
            <div className={uiStyles.row} role="group" aria-label="Dano sofrido">
              <Select aria-label="Tipo de dano" value={dmgOpts.type} onChange={(e) => setDmgOpts({ ...dmgOpts, type: e.target.value })}>
                {DAMAGE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                    {dmg.immune.includes(t.id) ? ' — imune' : rdFor(t.id) ? ` — RD ${rdFor(t.id)}` : ''}
                  </option>
                ))}
              </Select>
              <Select aria-label="Teste de resistência" value={dmgOpts.save} onChange={(e) => setDmgOpts({ ...dmgOpts, save: e.target.value as DamageSave })}>
                {(Object.keys(SAVE_LABELS) as DamageSave[]).map((k) => (
                  <option key={k} value={k}>
                    {SAVE_LABELS[k]}
                    {k === 'reflexosPassou' && dmg.evasion >= 1 ? ' (Evasão: nenhum dano)' : ''}
                    {k === 'reflexosFalhou' && dmg.evasion >= 2 ? ' (Evasão Aprimorada: metade)' : ''}
                  </option>
                ))}
              </Select>
              {dmg.halvers.map((h) => (
                <Checkbox
                  key={h.key}
                  label={`${h.label} (${h.cost} ${pmRes?.id.toUpperCase() ?? 'PM'})`}
                  checked={dmgOpts.halvers.includes(h.key)}
                  onChange={(e) => setDmgOpts({ ...dmgOpts, halvers: e.target.checked ? [...dmgOpts.halvers, h.key] : dmgOpts.halvers.filter((x) => x !== h.key) })}
                />
              ))}
              {(dmg.reducers ?? []).map((h) => (
                <Checkbox
                  key={h.key}
                  label={`${h.label}: RD ${h.rd} (${h.cost} ${pmRes?.id.toUpperCase() ?? 'PM'})`}
                  checked={dmgOpts.halvers.includes(h.key)}
                  onChange={(e) => setDmgOpts({ ...dmgOpts, halvers: e.target.checked ? [...dmgOpts.halvers, h.key] : dmgOpts.halvers.filter((x) => x !== h.key) })}
                />
              ))}
              {(Number(amounts[r.id]) || 0) > 0 && (
                <span aria-label="Dano a sofrer">
                  Sofre <strong>{taken(Number(amounts[r.id]) || 0)}</strong>
                </span>
              )}
            </div>
          )}
        </div>
      ))}
      </div>

      {targeting && sheet.attacks.length > 0 && <TargetPanel targeting={targeting} sheet={sheet} adapter={adapter} />}

      {sheet.attacks.length > 0 && (
        <table className={cx(uiStyles.table, s.attacks)}>
          <thead>
            <tr>
              <th>Ataque</th>
              <th>Teste</th>
              <th>Dano</th>
              <th>Crítico</th>
              {targeting?.data.open && <th>Alvo</th>}
            </tr>
          </thead>
          <tbody>
            {sheet.attacks.map((a) => (
              <tr key={a.itemId}>
                <td>
                  {a.name}
                  {a.range && <span className={uiStyles.muted}> ({a.range})</span>}
                </td>
                <td>
                  <Button size="sm" icon="dice" onClick={() => roll(`${adapter.character?.testDice ?? '1d20'} + ${a.attack}`, `Ataque com ${a.name}`)}>
                    {signed(a.attack)}
                  </Button>
                </td>
                <td>
                  <Button size="sm" icon="dice" onClick={() => roll(a.damage, `Dano de ${a.name}`)}>
                    {a.damage}
                  </Button>
                  {a.damageType && <span className={uiStyles.muted}> {a.damageType}</span>}
                </td>
                <td>{a.critical ?? '—'}</td>
                {targeting?.data.open && (
                  <td>
                    <Button size="sm" icon="sword" aria-label={`Atacar o alvo com ${a.name}`} onClick={() => void attackWith(a)}>
                      Atacar
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {sheet.attacks.length === 0 && <p className={uiStyles.muted}>Equipe uma arma no inventário para ver os ataques.</p>}

      {sheet.strikes?.map((st) => (
        <StrikeEditor key={st.abilityId} st={st} c={c} sheet={sheet} adapter={adapter} update={update} roll={roll} targeting={targeting} />
      ))}

      <div>
        <strong>Condições</strong>
        <div className={s.chips}>
          {c.conditions.map((cd) => (
            <Badge key={cd.id} tone="warning">
              {cd.name}{' '}
              <button type="button" className={s.chipX} aria-label={`Remover condição ${cd.name}`} onClick={() => update({ conditions: c.conditions.filter((x) => x.id !== cd.id) }, `Condição removida: ${cd.name}`)}>
                ×
              </button>
            </Badge>
          ))}
          {!c.conditions.length && <span className={uiStyles.muted}>Nenhuma.</span>}
        </div>
        <form
          className={uiStyles.row}
          onSubmit={(e) => {
            e.preventDefault();
            if (!condition.trim()) return;
            void update({ conditions: [...c.conditions, { id: createId(), name: condition.trim() }] }, `Condição: ${condition.trim()}`);
            setCondition('');
          }}
        >
          <TextInput aria-label="Nova condição" placeholder="Ex.: Abalado" value={condition} onChange={(e) => setCondition(e.target.value)} />
          <Button type="submit" size="sm" icon="plus">
            Aplicar
          </Button>
        </form>
      </div>

      <div>
        <strong>Validação</strong>
        <IssueList
          issues={sheet.issues}
          onToggleException={(id, waive) =>
            update({ exceptions: waive ? [...c.exceptions, id] : c.exceptions.filter((x) => x !== id) }, waive ? 'Exceção do mestre liberada' : 'Exceção do mestre removida')
          }
        />
      </div>
    </div>
  );
}

// ---------- Perícias ----------

export function SkillsBlock({ c, sheet, roll, update }: BlockProps) {
  const [onlyTrained, setOnlyTrained] = useState(false);
  const list = sheet.skills.filter((sk) => !onlyTrained || sk.trained);
  return (
    <>
      <Checkbox label="Somente treinadas" checked={onlyTrained} onChange={(e) => setOnlyTrained(e.target.checked)} />
      <table className={cx(uiStyles.table, s.skills)}>
        <thead>
          <tr>
            <th>Perícia</th>
            <th title="Treinada">Tr.</th>
            <th>Outros</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {list.map((sk) => {
            const overridden = sheet.derived.breakdown[`pericias.${sk.id}`]?.overridden;
            return (
              <tr key={sk.id} className={cx(sk.onlyTrained && !sk.trained && s.dim)}>
                <td>
                  <NameLink system={c.system} uid={sk.uid}>
                    {sk.name}
                  </NameLink>{' '}
                  <span className={uiStyles.muted}>
                    {sk.attribute}
                    {sk.armorPenalty ? '*' : ''}
                  </span>
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${sk.name} treinada`}
                    checked={sk.trained}
                    onChange={(e) => update({ skills: { ...c.skills, [sk.id]: { ...c.skills[sk.id], trained: e.target.checked } } }, `${sk.name}: ${e.target.checked ? 'treinada' : 'não treinada'}`)}
                  />
                </td>
                <td>
                  <CommitInput
                    numeric
                    className={s.tinyInput}
                    aria-label={`Outros bônus de ${sk.name}`}
                    value={sk.other}
                    onCommit={(v) => update({ skills: { ...c.skills, [sk.id]: { trained: sk.trained, other: Number(v) || 0 } } }, `${sk.name}: outros ${Number(v) || 0}`)}
                  />
                </td>
                <td>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={cx(overridden && s.statOverridden)}
                    disabled={sk.onlyTrained && !sk.trained}
                    title={sk.onlyTrained && !sk.trained ? 'Somente treinada' : `Rolar ${sk.name}`}
                    onClick={() => roll(`1d20 + ${sk.total}`, sk.name)}
                  >
                    {signed(sk.total)}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!sheet.skills.length && <p className={uiStyles.muted}>Nenhuma perícia nos pacotes ativos.</p>}
    </>
  );
}

// ---------- Inventário ----------

export function InventoryBlock({ c, sheet, rules, update }: BlockProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [name, setName] = useState('');
  const setItem = (id: string, patch: Partial<InventoryItem>, summary: string) => update({ inventory: c.inventory.map((it) => (it.id === id ? { ...it, ...patch } : it)) }, summary);
  const overloaded = sheet.load.max !== null && sheet.load.used > sheet.load.max;
  return (
    <>
      <div className={s.invHead}>
        <label className={s.inlineField}>
          <span>Dinheiro</span>
          <CommitInput numeric className={s.numInput} value={c.money} onCommit={(v) => update({ money: Number(v) || 0 }, `Dinheiro: ${c.money} → ${Number(v) || 0}`)} />
        </label>
        <span className={cx(s.load, overloaded && s.loadOver)}>
          Carga: {sheet.load.used}
          {sheet.load.max !== null ? `/${sheet.load.max}` : ''} espaços
        </span>
      </div>
      <ul className={s.invList}>
        {c.inventory.map((it) => (
          <li key={it.id} className={cx(s.invItem, it.equipped && s.invEquipped)}>
            <input
              type="checkbox"
              title="Equipado"
              aria-label={`Equipar ${it.name}`}
              checked={it.equipped}
              onChange={(e) => setItem(it.id, { equipped: e.target.checked }, `${it.name} ${e.target.checked ? 'equipado' : 'desequipado'}`)}
            />
            <span className={s.invName}>
              <NameLink system={c.system} uid={it.uid}>
                {it.name}
              </NameLink>
              {it.notes && <span className={uiStyles.muted}> — {it.notes}</span>}
            </span>
            <CommitInput numeric className={s.tinyInput} aria-label={`Quantidade de ${it.name}`} value={it.qty} onCommit={(v) => setItem(it.id, { qty: Math.max(0, Number(v) || 0) }, `${it.name}: quantidade ${Number(v) || 0}`)} />
            <span className={uiStyles.muted} title="Espaços">
              {it.slots * it.qty}e
            </span>
            <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => update({ inventory: c.inventory.filter((x) => x.id !== it.id) }, `${it.name} removido do inventário`)}>
              Remover {it.name}
            </Button>
          </li>
        ))}
      </ul>
      {!c.inventory.length && <p className={uiStyles.muted}>Inventário vazio.</p>}
      <div className={uiStyles.row}>
        <Button size="sm" icon="plus" onClick={() => setPickerOpen(true)}>
          Do pacote
        </Button>
        <form
          className={uiStyles.row}
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void update({ inventory: [...c.inventory, customItem(name.trim())] }, `${name.trim()} adicionado ao inventário`);
            setName('');
          }}
        >
          <TextInput aria-label="Novo item" placeholder="Item personalizado" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="sm" icon="plus">
            Adicionar
          </Button>
        </form>
      </div>
      <ContentPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Equipamento"
        system={c.system}
        contents={rules.contents.filter((x) => ['arma', 'armadura', 'item'].includes(x.type))}
        onPick={(rc) => {
          void update({ inventory: [...c.inventory, itemFromContent(rc)] }, `${rc.title} adicionado ao inventário`);
          setPickerOpen(false);
        }}
      />
    </>
  );
}

// ---------- Habilidades ----------

/** Habilidades usadas com PM (Durão, Cura pelas Mãos…): intensidade, custo, rolagem e o efeito na ficha. */
function UsesList({ c, sheet, adapter, update, roll, reroll, targeting }: Pick<BlockProps, 'c' | 'sheet' | 'adapter' | 'update' | 'roll' | 'reroll' | 'targeting'>) {
  const confirm = useConfirm();
  const attackWith = useAttack({ c, sheet, adapter, update, roll, targeting });
  const [level, setLevel] = useState<Record<string, number>>({});
  const [weapon, setWeapon] = useState<Record<string, string>>({});
  const pm = sheet.resources.find((r) => r.id === adapter.character?.spellResource);
  if (!sheet.uses?.length || !pm) return null;
  const unit = pm.id.toUpperCase();
  type Use = NonNullable<ComputedSheet['uses']>[number];
  // Ataque extra: a linha escolhida, ou a que tem o nome sugerido (Mordida, Patas…), ou a primeira.
  const attackOf = (u: Use) =>
    sheet.attacks.find((a) => a.itemId === weapon[u.key]) ??
    (u.attackHint ? sheet.attacks.find((a) => normalizeSearch(a.name).includes(normalizeSearch(u.attackHint!))) : undefined) ??
    sheet.attacks[0];
  const situationLabel = (key: string) => sheet.situations?.find((x) => x.key === key)?.label ?? key;
  const use = async (u: Use, n: number) => {
    const opt = u.options[n - 1]!;
    const name = u.options.length > 1 ? `${u.label} (${n})` : u.label;
    if (u.effect === 'recover') {
      const after = Math.min(pm.max, pm.current + opt.cost);
      await update({ resources: { ...c.resources, [pm.id]: { current: after, temp: pm.temp } } }, `${name}: +${after - pm.current} ${pm.label}`);
    } else if (u.effect === 'temp') {
      await update({ resources: { ...c.resources, [pm.id]: { current: pm.current, temp: pm.temp + opt.cost } } }, `${name}: +${opt.cost} ${pm.label} temporários`);
    } else if (u.effect === 'target') {
      // Opção do próximo ataque contra o alvo: o PM é gasto no ataque.
      targeting?.set((x) => ({ ...x, open: true, useOpts: x.useOpts.includes(u.key) ? x.useOpts : [...x.useOpts, u.key] }));
      return;
    } else {
      const after = pm.current - opt.cost;
      if (after < 0) {
        const ok = await confirm({ title: `Usar ${name}`, message: <p>Faltam pontos: {pm.current} → {after}. Usar mesmo assim?</p>, confirmLabel: 'Usar', danger: true });
        if (!ok) return;
      }
      const a = attackOf(u);
      if ((u.effect === 'attack' || u.effect === 'test') && a) {
        await attackWith(a, { label: `${name} (${a.name})`, cost: opt.cost, costLabel: name, ...(u.effect === 'test' ? { bonus: u.testBonus ?? 0, testOnly: true } : {}) });
        return;
      }
      await spendTogether(
        { c, sheet, adapter, update, roll },
        { cost: opt.cost, costLabel: name, ...(u.effect === 'situation' && u.situation ? { situation: { key: u.situation, label: situationLabel(u.situation) } } : {}) },
      );
      if (u.effect === 'reroll' || u.effect === 'best') reroll?.(u.effect === 'best', name);
    }
    if (opt.roll) roll(opt.roll, name);
  };
  const HINT: Partial<Record<Use['effect'], string>> = {
    situation: 'liga',
    attack: 'ataque extra',
    test: 'teste de ataque',
    reroll: 'rola de novo',
    best: 'rola de novo, fica o melhor',
    target: 'no próximo ataque contra o alvo',
    halve: 'dano à metade',
    reduce: 'RD contra um dano',
  };
  return (
    <>
      <h4 className={s.blockSub}>Usos com {pm.label}</h4>
      <ul className={s.featureList} aria-label={`Usos com ${pm.label}`}>
        {sheet.uses.map((u) => {
          const n = Math.min(u.options.length, level[u.key] ?? 1);
          const opt = u.options[n - 1]!;
          const verb = u.effect === 'recover' || u.effect === 'temp' ? `+${opt.cost} ${unit}${u.effect === 'temp' ? ' temp.' : ''}` : `${opt.cost} ${unit}`;
          const hint =
            u.effect === 'situation' && u.situation
              ? `liga ${situationLabel(u.situation)}`
              : u.effect === 'reduce'
                ? `RD ${u.rd ?? 0} contra um dano`
                : u.effect === 'test'
                  ? `teste de ataque ${signed(u.testBonus ?? 0)}`
                  : HINT[u.effect];
          const marked = u.effect === 'target' && targeting?.data.useOpts.includes(u.key);
          return (
            <li key={u.key} className={s.spell} title={u.source}>
              <span>
                {u.label}
                {opt.roll && <span className={uiStyles.muted}> — {opt.roll}</span>}
                {hint && <span className={uiStyles.muted}> — {hint}</span>}
              </span>
              {(u.effect === 'attack' || u.effect === 'test') && sheet.attacks.length > 1 && (
                <Select aria-label={`Ataque de ${u.label}`} value={attackOf(u)?.itemId ?? ''} onChange={(e) => setWeapon({ ...weapon, [u.key]: e.target.value })}>
                  {sheet.attacks.map((a) => (
                    <option key={a.itemId} value={a.itemId}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              )}
              {u.options.length > 1 && (
                <span className={s.situation}>
                  <button type="button" className={s.situationStep} aria-label={`Diminuir ${u.label}`} disabled={n <= 1} onClick={() => setLevel({ ...level, [u.key]: n - 1 })}>
                    −
                  </button>
                  <span aria-label={`Intensidade de ${u.label}`}>{n}</span>
                  <button type="button" className={s.situationStep} aria-label={`Aumentar ${u.label}`} disabled={n >= u.options.length} onClick={() => setLevel({ ...level, [u.key]: n + 1 })}>
                    +
                  </button>
                </span>
              )}
              <Button size="sm" icon="spark" aria-label={`Usar ${u.label} (${verb})`} aria-pressed={u.effect === 'target' ? !!marked : undefined} onClick={() => void use(u, n)}>
                {marked ? 'Marcado' : verb}
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function AbilitiesBlock({ c, sheet, rules, update, adapter, roll, reroll, targeting }: BlockProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [name, setName] = useState('');
  const dh = adapter.character?.creator === 'daggerheart';
  const cardIds = new Set(sheet.domainCards?.cards.map((x) => x.abilityId));
  const abilities = c.abilities.filter((a) => !cardIds.has(a.id));
  return (
    <>
      {dh && <DhCards c={c} sheet={sheet} rules={rules} update={update} />}
      <UsesList c={c} sheet={sheet} adapter={adapter} update={update} roll={roll} reroll={reroll} targeting={targeting} />
      {sheet.classFeatures.length > 0 && (
        <>
          <h4 className={s.blockSub}>Habilidades de classe</h4>
          <ul className={s.featureList}>
            {sheet.classFeatures.map((f) => (
              <li key={`${f.className}-${f.level}`}>
                <span className={s.featLevel}>
                  {f.className} {f.level}
                </span>{' '}
                {f.text}
              </li>
            ))}
          </ul>
        </>
      )}
      <h4 className={s.blockSub}>{dh ? 'Outras habilidades' : 'Poderes e habilidades'}</h4>
      <ul className={s.featureList}>
        {abilities.map((a) => (
          <li key={a.id}>
            <NameLink system={c.system} uid={a.uid}>
              {a.name}
            </NameLink>
            {a.source && <span className={uiStyles.muted}> — {a.source}</span>}{' '}
            <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => update({ abilities: c.abilities.filter((x) => x.id !== a.id) }, `${a.name} removido`)}>
              Remover {a.name}
            </Button>
          </li>
        ))}
      </ul>
      {!abilities.length && <p className={uiStyles.muted}>{dh ? 'Nenhuma outra habilidade.' : 'Nenhum poder escolhido.'}</p>}
      <div className={uiStyles.row}>
        {!dh && (
          <Button size="sm" icon="plus" onClick={() => setPickerOpen(true)}>
            Poder do pacote
          </Button>
        )}
        <form
          className={uiStyles.row}
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void update({ abilities: [...c.abilities, { id: createId(), name: name.trim(), source: 'Personalizado' }] }, `${name.trim()} adicionado`);
            setName('');
          }}
        >
          <TextInput aria-label="Nova habilidade" placeholder="Habilidade personalizada" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="sm" icon="plus">
            Adicionar
          </Button>
        </form>
      </div>
      <ContentPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Poderes"
        system={c.system}
        contents={rules.contents.filter((x) => x.type === 'poder')}
        onPick={(rc) => {
          void update({ abilities: [...c.abilities, abilityFromContent(rc)] }, `${rc.title} adicionado`);
          setPickerOpen(false);
        }}
      />
    </>
  );
}

// ---------- Magias ----------

/** Golpe montado (Golpe Pessoal): arma base, efeitos com custo e o ataque resultante. */
function StrikeEditor({ st, c, sheet, adapter, update, roll, targeting }: Pick<BlockProps, 'c' | 'sheet' | 'adapter' | 'update' | 'roll' | 'targeting'> & { st: NonNullable<ComputedSheet['strikes']>[number] }) {
  const confirm = useConfirm();
  const attackWith = useAttack({ c, sheet, adapter, update, roll, targeting });
  const conf = c.strikes?.[st.abilityId] ?? { effects: {} };
  const save = (patch: Partial<typeof conf>, summary: string) => update({ strikes: { ...(c.strikes ?? {}), [st.abilityId]: { ...conf, ...patch } } }, summary);
  const setEffect = (key: string, label: string, value: number) => save({ effects: { ...conf.effects, [key]: value } }, `${st.name}: ${label} ${value ? `(${value})` : 'removido'}`);
  const pm = sheet.resources.find((r) => r.id === adapter.character?.spellResource);
  const pv = sheet.damage ? sheet.resources.find((r) => r.id === sheet.damage!.resource) : undefined;
  // Conjurador: magias conhecidas até o círculo do efeito.
  const castable = st.spellCircle ? sheet.spells.filter((sp) => sp.circle !== undefined && sp.circle <= st.spellCircle! && sp.cost !== null) : [];
  const confirmUse = async () => {
    if (!pm) return false;
    const after = pm.current - st.cost;
    // Perto da Morte: só com um quarto dos PV ou menos. Sacrifício: perde PV ao usar.
    const limit = pv && st.maxLifeFraction ? Math.floor(pv.max * st.maxLifeFraction) : undefined;
    const tooHealthy = limit !== undefined && pv!.current > limit;
    return confirm({
      title: `Usar ${st.name}`,
      message: (
        <p>
          Gastar <strong>{st.cost}</strong> {pm.label} ({pm.current} → {after}).
          {st.lifeCost && pv ? ` Perde ${st.lifeCost} ${pv.label} (${pv.current} → ${pv.current - st.lifeCost}).` : ''}
          {tooHealthy ? ` Só pode ser usado com ${limit} ${pv!.label} ou menos.` : ''}
          {st.thrownMismatch ? ' A arma base não é de arremesso.' : ''}
        </p>
      ),
      confirmLabel: 'Usar',
      danger: after < 0 || tooHealthy || !!st.thrownMismatch,
    });
  };
  const use = async () => {
    if (!(await confirmUse())) return;
    await spendTogether({ c, sheet, adapter, update, roll }, { cost: st.cost, lifeCost: st.lifeCost, costLabel: st.name });
  };
  const useOnTarget = async () => {
    if (!st.attack || !(await confirmUse())) return;
    await attackWith(st.attack, { label: st.attack.name, advantage: st.advantage, target: st.target, cost: st.cost, lifeCost: st.lifeCost, costLabel: st.name });
  };
  const info = [
    st.range ? `Alcance: ${st.range}${RANGE_METERS[st.range] ? ` (${RANGE_METERS[st.range]})` : ''}` : '',
    st.fullAction ? 'ação completa' : '',
    st.target?.area ? 'atinge todas as criaturas em alcance curto (um teste contra cada Defesa)' : '',
    st.target?.ignoreLight ? 'ignora camuflagem e cobertura leves' : '',
    st.target?.ignoreRd ? `ignora ${st.target.ignoreRd} de RD` : '',
    st.target?.push ? 'empurra 1,5m a cada 10 de dano' : '',
    st.spellCost !== undefined ? `inclui ${st.spellCost} PM da magia` : '',
  ].filter(Boolean);
  return (
    <section className={s.strike} aria-label={st.name}>
      <div className={uiStyles.row}>
        <strong>{st.name}</strong>
        <Select aria-label={`Ataque base de ${st.name}`} value={st.itemId ?? ''} onChange={(e) => save({ itemId: e.target.value }, `${st.name}: ataque base alterado`)}>
          {sheet.attacks.map((a) => (
            <option key={a.itemId} value={a.itemId}>
              {a.name}
            </option>
          ))}
        </Select>
        {st.spellCircle !== undefined && (
          <Select aria-label={`Magia de ${st.name}`} value={st.spellId ?? ''} onChange={(e) => save({ spellId: e.target.value || undefined }, `${st.name}: magia ${e.target.selectedOptions[0]?.text ?? ''}`)}>
            <option value="">Magia (até {st.spellCircle}º círculo)</option>
            {castable.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name} ({sp.cost} PM)
              </option>
            ))}
          </Select>
        )}
      </div>
      <div className={s.situations} role="group" aria-label={`Efeitos de ${st.name}`}>
        {st.effects.map((ef) => (
          <span key={ef.key} className={cx(s.situation, ef.value > 0 && s.situationOn)} title={ef.text}>
            <button type="button" className={s.situationBtn} aria-pressed={ef.value > 0} onClick={() => setEffect(ef.key, ef.label, ef.value > 0 ? 0 : 1)}>
              {ef.label} ({ef.cost >= 0 ? '+' : ''}
              {ef.cost} PM)
            </button>
            {ef.max > 1 && ef.value > 0 && (
              <>
                <button type="button" className={s.situationStep} aria-label={`Diminuir ${ef.label}`} disabled={ef.value <= 1} onClick={() => setEffect(ef.key, ef.label, ef.value - 1)}>
                  −
                </button>
                <span aria-label={`Vezes de ${ef.label}`}>{ef.value}</span>
                <button type="button" className={s.situationStep} aria-label={`Aumentar ${ef.label}`} disabled={ef.value >= ef.max} onClick={() => setEffect(ef.key, ef.label, ef.value + 1)}>
                  +
                </button>
              </>
            )}
          </span>
        ))}
      </div>
      {info.length > 0 && (
        <p className={uiStyles.muted} aria-label={`Detalhes de ${st.name}`}>
          {info.join('; ')}
        </p>
      )}
      {st.thrownMismatch && <p className={uiStyles.muted}>Ricocheteante só funciona com armas de arremesso.</p>}
      {st.attack && (
        <div className={uiStyles.row}>
          <Button size="sm" icon="dice" onClick={() => roll(`${st.advantage && (adapter.character?.testDice ?? '1d20') === '1d20' ? '2d20kh1' : (adapter.character?.testDice ?? '1d20')} + ${st.attack!.attack}`, `Ataque: ${st.attack!.name}`)}>
            Ataque {signed(st.attack.attack)}
          </Button>
          <Button size="sm" icon="dice" onClick={() => roll(st.attack!.damage, `Dano: ${st.attack!.name}`)}>
            Dano {st.attack.damage}
          </Button>
          {st.attack.critical && <span className={uiStyles.muted}>Crítico {st.attack.critical}</span>}
          {pm && (
            <Button size="sm" variant="primary" icon="spark" onClick={use}>
              Usar ({st.cost} {pm.id.toUpperCase()})
            </Button>
          )}
          {pm && targeting?.data.open && (
            <Button size="sm" variant="primary" icon="sword" aria-label={`${st.name} no alvo (${st.cost} ${pm.id.toUpperCase()})`} onClick={useOnTarget}>
              No alvo
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function SpellsBlock({ c, sheet, rules, adapter, update, roll }: BlockProps) {
  const confirm = useConfirm();
  const [pickerOpen, setPickerOpen] = useState(false);
  const resId = adapter.character?.spellResource;
  const res = sheet.resources.find((r) => r.id === resId);

  const [casting, setCasting] = useState<{ sp: ComputedSheet['spells'][number]; chosen: number[] } | null>(null);
  const cast = async (name: string, cost: number | null) => {
    if (!res || cost === null) return;
    const after = res.current - cost;
    const ok = await confirm({
      title: `Lançar ${name}`,
      message: (
        <p>
          Gastar <strong>{cost}</strong> {res.label} ({res.current} → {after}).{after < 0 && ' O personagem não tem pontos suficientes.'}
        </p>
      ),
      confirmLabel: 'Lançar',
      danger: after < 0,
    });
    if (!ok) return;
    await update({ resources: { ...c.resources, [res.id]: { current: after, temp: res.temp } } }, `${name} lançada: −${cost} ${res.label}`);
  };

  // Aprimoramentos somam ao custo base; reduções e "à metade" valem depois deles.
  const castCost = (sp: ComputedSheet['spells'][number], chosen: number[]) => {
    const extra = chosen.reduce((s2, i) => s2 + (sp.enhancements?.[i]?.cost ?? 0), 0);
    return sp.costRule ? finalSpellCost(sp.costRule.base + extra, sp.costRule.adjust, sp.costRule.half) : (sp.cost ?? 0) + extra;
  };

  return (
    <>
      <ul className={s.featureList}>
        {sheet.spells.map((sp) => (
          <li key={sp.id} className={s.spell}>
            <span>
              <NameLink system={c.system} uid={sp.uid}>
                {sp.name}
              </NameLink>
              {sp.circle !== undefined && <span className={uiStyles.muted}> — {sp.circle}º círculo</span>}
              {sp.dc !== undefined && <span className={uiStyles.muted}> · CD {sp.dc}</span>}
              {(sheet.spellMarks ?? []).map((mk) => {
                const on = !!sp.marks?.includes(mk.key);
                return (
                  <Checkbox
                    key={mk.key}
                    label={mk.label}
                    checked={on}
                    onChange={(e) =>
                      update(
                        { spells: c.spells.map((x) => (x.id === sp.id ? { ...x, marks: e.target.checked ? [...(x.marks ?? []), mk.key] : (x.marks ?? []).filter((k) => k !== mk.key) } : x)) },
                        `${sp.name}: ${mk.label} ${e.target.checked ? 'marcada' : 'desmarcada'}`,
                      )
                    }
                  />
                );
              })}
            </span>
            {sp.damage && (
              <Button size="sm" icon="dice" variant="ghost" onClick={() => roll(sp.damage!, `Dano de ${sp.name}${sp.damageType ? ` (${sp.damageType})` : ''}`)}>
                {sp.damage}
              </Button>
            )}
            {sp.cost !== null && res && (
              <Button size="sm" icon="spark" onClick={() => (sp.enhancements?.length ? setCasting({ sp, chosen: [] }) : cast(sp.name, sp.cost))}>
                {sp.cost} {res.id.toUpperCase()}
              </Button>
            )}
            <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => update({ spells: c.spells.filter((x) => x.id !== sp.id) }, `${sp.name} removida`)}>
              Remover {sp.name}
            </Button>
          </li>
        ))}
      </ul>
      {!c.spells.length && <p className={uiStyles.muted}>Nenhuma magia conhecida.</p>}
      {casting && res && (
        <Dialog
          open
          title={`Lançar ${casting.sp.name}`}
          onClose={() => setCasting(null)}
          footer={
            <>
              <Button onClick={() => setCasting(null)}>Cancelar</Button>
              <Button
                variant="primary"
                icon="spark"
                onClick={() => {
                  const name = casting.chosen.length ? `${casting.sp.name} (+${casting.chosen.length} aprimoramento${casting.chosen.length > 1 ? 's' : ''})` : casting.sp.name;
                  setCasting(null);
                  void cast(name, castCost(casting.sp, casting.chosen));
                }}
              >
                Lançar por {castCost(casting.sp, casting.chosen)} {res.id.toUpperCase()}
              </Button>
            </>
          }
        >
          <p className={uiStyles.muted}>Custo base {casting.sp.cost} {res.label}. Marque os aprimoramentos usados (o custo se soma).</p>
          <div className={uiStyles.stack}>
            {casting.sp.enhancements!.map((en, i) => (
              <Checkbox
                key={i}
                label={`+${en.cost} ${res.id.toUpperCase()}: ${en.text}`}
                checked={casting.chosen.includes(i)}
                onChange={(e) => setCasting({ ...casting, chosen: e.target.checked ? [...casting.chosen, i] : casting.chosen.filter((x) => x !== i) })}
              />
            ))}
          </div>
        </Dialog>
      )}
      <Button size="sm" icon="plus" onClick={() => setPickerOpen(true)}>
        Adicionar magia
      </Button>
      <ContentPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Magias"
        system={c.system}
        contents={rules.contents.filter((x) => x.type === 'magia')}
        onPick={(rc) => {
          void update({ spells: [...c.spells, spellFromContent(rc, adapter.character)] }, `${rc.title} aprendida`);
          setPickerOpen(false);
        }}
      />
    </>
  );
}

// ---------- Texto ----------

export function StoryBlock({ c, update }: BlockProps) {
  return (
    <div className={uiStyles.stack}>
      <label className={s.inlineField}>
        <span>Aparência</span>
        <CommitTextArea rows={3} value={c.appearance ?? ''} onCommit={(v) => update({ appearance: v }, 'Aparência editada')} />
      </label>
      <label className={s.inlineField}>
        <span>História (Markdown)</span>
        <CommitTextArea rows={8} value={c.story} onCommit={(v) => update({ story: v }, 'História editada')} />
      </label>
      {c.story && (
        <details>
          <summary>Visualizar</summary>
          <Markdown source={c.story} />
        </details>
      )}
    </div>
  );
}

export function NotesBlock({ c, update }: BlockProps) {
  return <CommitTextArea rows={8} aria-label="Anotações" value={c.notes} onCommit={(v) => update({ notes: v }, 'Anotações editadas')} />;
}

// ---------- Experiências ----------

export function ExperiencesBlock({ c, rules, roll, adapter, update }: BlockProps) {
  const [name, setName] = useState('');
  const list = c.experiences ?? [];
  const start = Number(rules.formulas.experienciaValor);
  const dice = adapter.character?.testDice ?? '1d20';
  const save = (next: typeof list, summary: string) => update({ experiences: next }, summary);
  return (
    <div className={s.experiences}>
      {list.length === 0 && <p className={uiStyles.muted}>Nenhuma Experiência registrada.</p>}
      <ul className={s.expList}>
        {list.map((x) => (
          <li key={x.id} className={s.expItem}>
            <CommitInput aria-label="Experiência" value={x.name} onCommit={(v) => save(list.map((y) => (y.id === x.id ? { ...y, name: v } : y)), `Experiência renomeada: ${v}`)} />
            <CommitInput
              numeric
              aria-label={`Modificador de ${x.name}`}
              className={s.numInput}
              value={x.value}
              onCommit={(v) => save(list.map((y) => (y.id === x.id ? { ...y, value: Number(v) || 0 } : y)), `${x.name}: ${signed(Number(v) || 0)}`)}
            />
            <Button size="sm" variant="ghost" icon="dice" iconOnly onClick={() => roll(`${dice} + ${x.value}`, `Experiência: ${x.name}`)}>
              Rolar com {x.name}
            </Button>
            <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => save(list.filter((y) => y.id !== x.id), `Experiência removida: ${x.name}`)}>
              Remover {x.name}
            </Button>
          </li>
        ))}
      </ul>
      <form
        className={uiStyles.row}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void save([...list, { id: createId(), name: name.trim(), value: Number.isFinite(start) ? start : 0 }], `Nova Experiência: ${name.trim()}`);
          setName('');
        }}
      >
        <TextInput aria-label="Nova Experiência" placeholder="Nova Experiência" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" size="sm" icon="plus">
          Adicionar
        </Button>
      </form>
    </div>
  );
}

export const BLOCK_COMPONENTS: Record<string, (p: BlockProps) => ReactNode> = {
  identity: IdentityBlock,
  attributes: AttributesBlock,
  combat: CombatBlock,
  skills: SkillsBlock,
  inventory: InventoryBlock,
  abilities: AbilitiesBlock,
  spells: SpellsBlock,
  story: StoryBlock,
  notes: NotesBlock,
  experiences: ExperiencesBlock,
};
