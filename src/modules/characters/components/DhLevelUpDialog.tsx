/**
 * Subir de nível em Daggerheart: conquista do patamar, opções de avanço marcadas como no guia
 * de classe (caixas já marcadas aparecem marcadas e travadas), limiares e a carta de domínio
 * do nível. Tudo é aplicado de uma vez ao confirmar.
 */
import { useMemo, useState } from 'react';
import { contentsOfType, findContent } from '@/core/characters/systemRules';
import { notify } from '@/core/notifications/notify';
import { classDomains, DH_ATTRS, subclassDetails } from '@/systems/daggerheart/character';
import {
  applyDhLevelUp,
  availableSlots,
  cardOptions,
  dhChoicesPerLevel,
  dhLevel,
  dhTier,
  isAchievementLevel,
  multiclassDomains,
  nextSubclassCard,
  planIssues,
  tierCardMax,
  unmarkedAttributes,
  type DhPick,
} from '@/systems/daggerheart/levelUp';
import { Button, Dialog, Field, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import type { BlockProps } from './SheetBlocks';
import s from '../characters.module.css';

const cardLabel = (rc: { title: string; data: { mechanics?: { fields?: Record<string, unknown> } } }) => {
  const f = rc.data.mechanics?.fields ?? {};
  return `${rc.title} (${String(f.dominio ?? '')}, nível ${String(f.nivel ?? '?')})`;
};

export function DhLevelUpDialog({ open, onClose, c, rules, sheet, update }: BlockProps & { open: boolean; onClose: () => void }) {
  const level = dhLevel(c) + 1;
  const tier = dhTier(rules, level);
  const achievement = isAchievementLevel(rules, level);
  const want = dhChoicesPerLevel(rules);
  const slots = useMemo(() => availableSlots(c, rules, level), [c, rules, level]);
  const [picks, setPicks] = useState<DhPick[]>([]);
  const [newExperience, setNewExperience] = useState('');
  const [card, setCard] = useState('');
  const [swapFrom, setSwapFrom] = useState('');
  const [swapTo, setSwapTo] = useState('');

  const spent = picks.reduce((n, p) => n + (slots.find((x) => x.tier === p.tier && x.option.id === p.option)?.option.cost ?? 1), 0);
  const mcPick = picks.find((p) => p.option === 'multiclasse');
  const cards = cardOptions(c, rules, level, mcPick?.mcDomain);
  const plan = { picks, newExperience, card, swapFrom: swapFrom || undefined, swapTo: swapTo || undefined };
  const issues = planIssues(c, rules, plan);
  const freeAttrs = unmarkedAttributes(c, rules, level);
  const subNext = nextSubclassCard(c, rules);
  const ownCards = c.abilities.filter((a) => a.source?.startsWith('Carta de domínio'));
  const swapLevel = Number(ownCards.find((a) => a.id === swapFrom)?.level) || 0;
  const classEntry = c.classes[0] ? findContent(rules, c.classes[0].uid) : undefined;
  const otherClasses = contentsOfType(rules, 'classe').filter((x) => x.uid !== classEntry?.uid);

  const reset = () => {
    setPicks([]);
    setNewExperience('');
    setCard('');
    setSwapFrom('');
    setSwapTo('');
  };
  const close = () => {
    reset();
    onClose();
  };
  const togglePick = (tierN: number, option: string, on: boolean) => {
    if (on) setPicks([...picks, { tier: tierN, option }]);
    else {
      const i = picks.map((p) => `${p.tier}:${p.option}`).lastIndexOf(`${tierN}:${option}`);
      setPicks(picks.filter((_, j) => j !== i));
    }
  };
  const setPick = (i: number, patch: Partial<DhPick>) => setPicks(picks.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const confirm = async () => {
    if (issues.length) return;
    const { patch, summary } = applyDhLevelUp(c, rules, plan);
    await update(patch, summary);
    notify.success(`Nível ${level}!`, summary.replace(/^Subiu para o nível \d+ \([^)]*\): /, ''));
    close();
  };

  const before = sheet.derived.values;
  const tiers = [...new Set(slots.map((x) => x.tier))];

  return (
    <Dialog
      title={`Subir para o nível ${level}${tier ? ` (${tier}º patamar)` : ''}`}
      open={open}
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Cancelar</Button>
          <Button variant="primary" icon="star" disabled={issues.length > 0} onClick={confirm}>
            Subir de nível
          </Button>
        </>
      }
    >
      {achievement && (
        <section className={s.lvSection}>
          <h3 className={s.lvTitle}>Conquistas do {tier}º patamar</h3>
          <p className={uiStyles.muted}>
            Proficiência +1 (já calculada pelo nível){level > 2 ? '; as marcações dos atributos são apagadas' : ''}. Crie uma Experiência nova com +{Number(rules.formulas.experienciaValor) || 2}.
          </p>
          <Field label="Experiência nova" htmlFor="lv-exp">
            <TextInput id="lv-exp" value={newExperience} onChange={(e) => setNewExperience(e.target.value)} />
          </Field>
        </section>
      )}

      <section className={s.lvSection}>
        <h3 className={s.lvTitle}>
          Opções de avanço <span className={uiStyles.muted}>({spent} de {want} marcações)</span>
        </h3>
        {tiers.map((t) => (
          <div key={t}>
            {tiers.length > 1 && <p className={s.lvTier}>{t}º patamar{t < (tier ?? 0) ? ' (espaços livres do patamar anterior)' : ''}</p>}
            <ul className={s.lvList}>
              {slots
                .filter((x) => x.tier === t)
                .map((x) => {
                  const total = x.option.slots[t] ?? 0;
                  const used = total - x.free;
                  const mine = picks.filter((p) => p.tier === t && p.option === x.option.id).length;
                  const label =
                    x.option.id === 'subclasse' && subNext
                      ? `${x.option.label} (${subNext.title})`
                      : x.option.id === 'carta'
                        ? `${x.option.label} (nível máx.: ${tierCardMax(rules, t, level)})`
                        : x.option.label;
                  return (
                    <li key={x.option.id} className={cx(s.lvRow, x.blocked && s.lvBlocked)}>
                      <span className={s.lvBoxes}>
                        {Array.from({ length: total }, (_, i) => {
                          const isUsed = i < used;
                          const isMine = !isUsed && i < used + mine;
                          const canAdd = !x.blocked && spent + x.option.cost <= want;
                          return (
                            <input
                              key={i}
                              type="checkbox"
                              className={cx(x.option.cost > 1 && s.lvBoxWide)}
                              aria-label={`${label} — espaço ${i + 1}${t !== tier ? ` (${t}º patamar)` : ''}`}
                              checked={isUsed || isMine}
                              disabled={isUsed || (!isMine && (!canAdd || i !== used + mine))}
                              onChange={(e) => togglePick(t, x.option.id, e.target.checked)}
                            />
                          );
                        })}
                      </span>
                      <span>
                        {label}
                        {x.option.cost > 1 && <span className={uiStyles.muted}> Gasta as {x.option.cost} marcações do nível.</span>}
                        {x.blocked && <span className={uiStyles.muted}> ({x.blocked})</span>}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}

        {picks.map((p, i) => {
          if (p.option === 'atributos')
            return (
              <Field key={i} label="Atributos marcados (+1 em cada)" htmlFor={`lv-at-${i}`}>
                <span className={s.lvPair}>
                  {[0, 1].map((k) => (
                    <Select
                      key={k}
                      id={k ? undefined : `lv-at-${i}`}
                      aria-label={`Atributo ${k + 1}`}
                      value={p.attrs?.[k] ?? ''}
                      onChange={(e) => {
                        const a = [...(p.attrs ?? ['', ''])];
                        a[k] = e.target.value;
                        setPick(i, { attrs: a });
                      }}
                    >
                      <option value="">—</option>
                      {DH_ATTRS.filter((a) => freeAttrs.includes(a.id)).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </Select>
                  ))}
                </span>
              </Field>
            );
          if (p.option === 'experiencias')
            return (
              <Field key={i} label="Experiências (+1 em cada)" htmlFor={`lv-ex-${i}`}>
                <span className={s.lvPair}>
                  {[0, 1].map((k) => (
                    <Select
                      key={k}
                      id={k ? undefined : `lv-ex-${i}`}
                      aria-label={`Experiência ${k + 1}`}
                      value={p.exps?.[k] ?? ''}
                      onChange={(e) => {
                        const a = [...(p.exps ?? ['', ''])];
                        a[k] = e.target.value;
                        setPick(i, { exps: a.filter(Boolean) });
                      }}
                    >
                      <option value="">—</option>
                      {(c.experiences ?? []).map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name} (+{x.value})
                        </option>
                      ))}
                    </Select>
                  ))}
                </span>
              </Field>
            );
          if (p.option === 'carta')
            return (
              <Field key={i} label="Carta de domínio do avanço" htmlFor={`lv-cd-${i}`}>
                <Select id={`lv-cd-${i}`} value={p.card ?? ''} onChange={(e) => setPick(i, { card: e.target.value })}>
                  <option value="">—</option>
                  {cardOptions(c, rules, tierCardMax(rules, p.tier, level), mcPick?.mcDomain).map((rc) => (
                    <option key={rc.uid} value={rc.uid}>
                      {cardLabel(rc)}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          if (p.option === 'multiclasse') {
            const mcEntry = p.mcClass ? findContent(rules, p.mcClass) : undefined;
            return (
              <div key={i} className={s.lvPair}>
                <Field label="Classe adicional" htmlFor={`lv-mc-${i}`}>
                  <Select id={`lv-mc-${i}`} value={p.mcClass ?? ''} onChange={(e) => setPick(i, { mcClass: e.target.value, mcDomain: undefined, mcSubclass: undefined })}>
                    <option value="">—</option>
                    {otherClasses.map((x) => (
                      <option key={x.uid} value={x.uid}>
                        {x.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Domínio novo" htmlFor={`lv-md-${i}`}>
                  <Select id={`lv-md-${i}`} value={p.mcDomain ?? ''} onChange={(e) => setPick(i, { mcDomain: e.target.value })}>
                    <option value="">—</option>
                    {(p.mcClass ? multiclassDomains(c, rules, p.mcClass) : []).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Subclasse (carta fundamental)" htmlFor={`lv-ms-${i}`}>
                  <Select id={`lv-ms-${i}`} value={p.mcSubclass ?? ''} onChange={(e) => setPick(i, { mcSubclass: e.target.value })}>
                    <option value="">—</option>
                    {subclassDetails(mcEntry?.data).map((x) => (
                      <option key={x.name} value={x.name}>
                        {x.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            );
          }
          return null;
        })}
      </section>

      <section className={s.lvSection}>
        <h3 className={s.lvTitle}>Limiares de dano</h3>
        <p className={uiStyles.muted}>
          Sobem +1 com o nível
          {Number.isFinite(before.limiarMaior) && Number.isFinite(before.limiarGrave) ? `: maior ${before.limiarMaior} → ${before.limiarMaior! + 1}, grave ${before.limiarGrave} → ${before.limiarGrave! + 1}` : ''}.
        </p>
      </section>

      <section className={s.lvSection}>
        <h3 className={s.lvTitle}>Carta de domínio do nível</h3>
        <p className={uiStyles.muted}>
          Domínios: {[...classDomains(classEntry?.data), ...(mcPick?.mcDomain ? [`${mcPick.mcDomain} (até nível ${Math.ceil(level / 2)})`] : [])].join(', ') || '—'}.
        </p>
        <Field label="Carta nova" htmlFor="lv-card">
          <Select id="lv-card" value={card} onChange={(e) => setCard(e.target.value)}>
            <option value="">—</option>
            {cards.map((rc) => (
              <option key={rc.uid} value={rc.uid}>
                {cardLabel(rc)}
              </option>
            ))}
          </Select>
        </Field>
        {ownCards.length > 0 && (
          <div className={s.lvPair}>
            <Field label="Trocar uma carta (opcional)" htmlFor="lv-swap-from">
              <Select id="lv-swap-from" value={swapFrom} onChange={(e) => (setSwapFrom(e.target.value), setSwapTo(''))}>
                <option value="">— não trocar —</option>
                {ownCards.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            {swapFrom && (
              <Field label="Por" htmlFor="lv-swap-to">
                <Select id="lv-swap-to" value={swapTo} onChange={(e) => setSwapTo(e.target.value)}>
                  <option value="">—</option>
                  {cards
                    .filter((rc) => (Number(rc.data.mechanics?.fields?.nivel) || 0) <= swapLevel && rc.uid !== card)
                    .map((rc) => (
                      <option key={rc.uid} value={rc.uid}>
                        {cardLabel(rc)}
                      </option>
                    ))}
                </Select>
              </Field>
            )}
          </div>
        )}
      </section>

      {issues.length > 0 && (
        <ul className={s.lvIssues}>
          {issues.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
