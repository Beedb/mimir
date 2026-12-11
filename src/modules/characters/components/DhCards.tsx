/**
 * Cartas de domínio do Daggerheart na ficha: mão (até 5 ativas) e reserva, troca
 * (de graça num descanso ou marcando PF igual ao custo de troca), custos de
 * Esperança e PF, "uma vez por descanso", marcadores e as escolhas de cada carta.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import type { CharacterRecord } from '@/core/characters/types';
import type { SheetDomainCard } from '@/systems/types';
import { cardChoiceKey, markersKey, PERMANENT, RESERVE, usedKey } from '@/systems/daggerheart/cards';
import { Badge, Button, Checkbox, Select, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { abilityFromContent } from '../helpers';
import { ContentPickerDialog } from './ContentPicker';
import type { BlockProps } from './SheetBlocks';
import s from '../characters.module.css';

const RES_LABEL: Record<string, [string, string]> = { esperanca: ['Gastar', 'Esperança'], fadiga: ['Marcar', 'PF'] };

export function DhCards({ c, sheet, rules, update }: Pick<BlockProps, 'c' | 'sheet' | 'rules' | 'update'>) {
  const confirm = useConfirm();
  const [pickerOpen, setPickerOpen] = useState(false);
  const dc = sheet.domainCards;
  const list = (key: string) => c.choices?.[key] ?? [];
  const setChoices = (patch: Record<string, string[]>): Partial<CharacterRecord> => ({ choices: { ...(c.choices ?? {}), ...patch } });
  const res = (id: string) => sheet.resources.find((r) => r.id === id);
  const full = !!dc && dc.hand >= dc.handMax;

  /** Gasta (Esperança) ou marca (PF) n pontos; pergunta antes se faltar. */
  const spend = async (id: string, n: number, label: string, extra: Partial<CharacterRecord> = {}) => {
    const r = res(id);
    if (!r) return false;
    const after = r.current - n;
    if (after < 0) {
      const ok = await confirm({ title: label, message: <p>{r.label}: {r.current} → {after}. Usar mesmo assim?</p>, confirmLabel: 'Usar', danger: true });
      if (!ok) return false;
    }
    await update({ ...extra, resources: { ...c.resources, ...(extra.resources ?? {}), [id]: { current: after, temp: r.temp } } }, `${label}: ${r.label} ${r.current} → ${after}`);
    return true;
  };

  const toReserve = (card: SheetDomainCard) => update(setChoices({ [RESERVE]: [...list(RESERVE), card.abilityId] }), `${card.name} foi para a reserva`);
  const toHand = (card: SheetDomainCard, pay: boolean) => {
    const patch = setChoices({ [RESERVE]: list(RESERVE).filter((x) => x !== card.abilityId) });
    if (pay && card.swapCost > 0) return spend('fadiga', card.swapCost, `${card.name} trocada para a mão`, patch);
    return update(patch, `${card.name} voltou para a mão${pay ? '' : ' (descanso)'}`);
  };
  const rest = (long: boolean) => {
    const next = { ...(c.situations ?? {}) };
    for (const card of dc?.cards ?? []) if (card.used && (long || card.perRest === 'descanso')) delete next[usedKey(card.abilityId)];
    return update({ situations: next }, long ? 'Descanso longo: usos das cartas renovados' : 'Descanso: usos das cartas renovados');
  };
  const setSit = (key: string, value: number, summary: string) => update({ situations: { ...(c.situations ?? {}), [key]: value } }, summary);
  const toggleChoice = (card: SheetDomainCard, key: string, on: boolean) => {
    const current = list(cardChoiceKey(card.abilityId));
    const next = on ? [...current, key] : current.filter((x) => x !== key);
    const done = card.choiceCount !== undefined && next.length === card.choiceCount;
    // "Em seguida, coloque esta carta na sua reserva permanentemente."
    const perm: Record<string, string[]> = done && card.goesToPermanentReserve ? { [PERMANENT]: [...new Set([...list(PERMANENT), card.abilityId])] } : {};
    return update(setChoices({ [cardChoiceKey(card.abilityId)]: next, ...perm }), `${card.name}: ${card.choices!.find((o) => o.key === key)!.label} ${on ? 'escolhido' : 'desmarcado'}`);
  };

  if (!dc)
    return (
      <>
        <h4 className={s.blockSub}>Cartas de domínio</h4>
        <p className={uiStyles.muted}>Nenhuma carta de domínio.</p>
        <AddCard open={pickerOpen} setOpen={setPickerOpen} c={c} rules={rules} update={update} />
      </>
    );

  const hand = dc.cards.filter((x) => x.inHand);
  const reserve = dc.cards.filter((x) => !x.inHand && !x.permanentReserve);
  const gone = dc.cards.filter((x) => x.permanentReserve);
  const row = (card: SheetDomainCard) => (
    <li key={card.abilityId} className={s.dhCard}>
      <div className={s.dhCardHead}>
        {card.uid ? <Link to={`/regras/${c.system}/assunto/${encodeURIComponent(card.uid)}`}>{card.name}</Link> : card.name}
        <span className={uiStyles.muted}>
          {[card.domain, `Nível ${card.level}`, card.kind, `Troca ${card.swapCost}`].filter(Boolean).join(' · ')}
          {card.outsideLimit && ' · fora do limite da mão'}
        </span>
      </div>
      {card.effects.length > 0 && (
        <div className={s.chips}>
          {card.effects.map((e) => (
            <Badge key={e.label} tone={e.active ? 'accent' : undefined} title={e.active ? 'Valendo na ficha' : 'Ainda não vale'}>
              {e.label}
              {e.hint && ` (${e.hint})`}
            </Badge>
          ))}
        </div>
      )}
      {card.choices && (
        <fieldset className={s.dhChoices}>
          <legend>
            {card.name}: escolha {card.choiceCount}
          </legend>
          {card.choices.map((o) => (
            <Checkbox
              key={o.key}
              label={o.label}
              checked={o.on}
              disabled={!o.on && card.choices!.filter((x) => x.on).length >= (card.choiceCount ?? 0)}
              onChange={(e) => void toggleChoice(card, o.key, e.target.checked)}
            />
          ))}
        </fieldset>
      )}
      {card.experiences && <ExperienceBonus c={c} card={card} update={update} setChoices={setChoices} list={list} />}
      <div className={s.dhCardActions}>
        {card.inHand &&
          card.costs.map((k) => {
            const [verb, unit] = RES_LABEL[k.resource] ?? ['Gastar', k.resource];
            return (
              <Button key={`${k.resource}${k.amount}`} size="sm" icon="spark" disabled={!res(k.resource)} onClick={() => void spend(k.resource, k.amount, card.name)}>
                {verb} {k.amount} {unit}
              </Button>
            );
          })}
        {card.inHand && card.perRest && (
          <Checkbox
            label={`Usada (uma vez por ${card.perRest})`}
            checked={card.used}
            onChange={(e) => void setSit(usedKey(card.abilityId), e.target.checked ? 1 : 0, `${card.name}: ${e.target.checked ? 'usada' : 'disponível'}`)}
          />
        )}
        {card.markers !== undefined && (
          <span className={s.situation}>
            <span>Marcadores</span>
            <button type="button" className={s.situationStep} aria-label={`Tirar marcador de ${card.name}`} disabled={card.markers <= 0} onClick={() => void setSit(markersKey(card.abilityId), card.markers! - 1, `${card.name}: ${card.markers! - 1} marcadores`)}>
              −
            </button>
            <span aria-label={`Marcadores em ${card.name}`}>{card.markers}</span>
            <button type="button" className={s.situationStep} aria-label={`Pôr marcador em ${card.name}`} onClick={() => void setSit(markersKey(card.abilityId), card.markers! + 1, `${card.name}: ${card.markers! + 1} marcadores`)}>
              +
            </button>
          </span>
        )}
        {card.inHand && !card.outsideLimit && (
          <Button size="sm" variant="ghost" onClick={() => void toReserve(card)}>
            Para a reserva
          </Button>
        )}
        {!card.inHand && !card.permanentReserve && (
          <>
            <Button size="sm" disabled={full} onClick={() => void toHand(card, false)} title="Num descanso, a troca não custa nada.">
              Para a mão (descanso)
            </Button>
            <Button size="sm" disabled={full} onClick={() => void toHand(card, true)}>
              Trocar agora{card.swapCost > 0 ? ` (marcar ${card.swapCost} PF)` : ''}
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="ghost"
          icon="x"
          iconOnly
          onClick={() =>
            void update(
              {
                abilities: c.abilities.filter((x) => x.id !== card.abilityId),
                ...setChoices({ [RESERVE]: list(RESERVE).filter((x) => x !== card.abilityId), [PERMANENT]: list(PERMANENT).filter((x) => x !== card.abilityId) }),
              },
              `${card.name} removida`,
            )
          }
        >
          Remover {card.name}
        </Button>
      </div>
    </li>
  );

  return (
    <section aria-label="Cartas de domínio">
      <div className={s.dhCardsTop}>
        <h4 className={s.blockSub}>
          Mão: {dc.hand}/{dc.handMax} cartas ativas
        </h4>
        <div className={uiStyles.row}>
          <Button size="sm" variant="ghost" onClick={() => void rest(false)}>
            Descanso curto
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void rest(true)}>
            Descanso longo
          </Button>
        </div>
      </div>
      <ul className={s.dhCardList} aria-label="Mão">
        {hand.map(row)}
      </ul>
      {!hand.length && <p className={uiStyles.muted}>Nenhuma carta na mão.</p>}
      {reserve.length > 0 && (
        <>
          <h4 className={s.blockSub}>Reserva</h4>
          {full && <p className={uiStyles.muted}>A mão está cheia: mande uma carta para a reserva antes de trazer outra.</p>}
          <ul className={cx(s.dhCardList, s.dhReserve)} aria-label="Reserva">
            {reserve.map(row)}
          </ul>
        </>
      )}
      {gone.length > 0 && (
        <>
          <h4 className={s.blockSub}>Na reserva permanentemente</h4>
          <ul className={cx(s.dhCardList, s.dhReserve)} aria-label="Reserva permanente">
            {gone.map(row)}
          </ul>
        </>
      )}
      <AddCard open={pickerOpen} setOpen={setPickerOpen} c={c} rules={rules} update={update} />
    </section>
  );
}

function AddCard({ open, setOpen, c, rules, update }: { open: boolean; setOpen: (v: boolean) => void } & Pick<BlockProps, 'c' | 'rules' | 'update'>) {
  return (
    <>
      <div className={uiStyles.row}>
        <Button size="sm" icon="plus" onClick={() => setOpen(true)}>
          Carta de domínio
        </Button>
      </div>
      <ContentPickerDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cartas de domínio"
        system={c.system}
        contents={rules.contents.filter((x) => x.type === 'carta-dominio')}
        onPick={(rc) => {
          void update({ abilities: [...c.abilities, abilityFromContent(rc)] }, `${rc.title} adicionada`);
          setOpen(false);
        }}
      />
    </>
  );
}

/** Mestre do Ofício: "+2 em duas de suas Experiências, ou +3 em apenas uma." */
function ExperienceBonus({
  c,
  card,
  update,
  setChoices,
  list,
}: Pick<BlockProps, 'c' | 'update'> & { card: SheetDomainCard; setChoices: (p: Record<string, string[]>) => Partial<CharacterRecord>; list: (k: string) => string[] }) {
  const [mode, setMode] = useState<'um' | 'dois'>('dois');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const exps = c.experiences ?? [];
  if (card.experiences!.applied) return <p className={uiStyles.muted}>Bônus nas Experiências já aplicado.</p>;
  const picked = mode === 'um' ? [a] : [a, b];
  const ok = picked.every(Boolean) && new Set(picked).size === picked.length;
  const bonus = mode === 'um' ? 3 : 2;
  const apply = () =>
    update(
      {
        experiences: exps.map((x) => (picked.includes(x.id) ? { ...x, value: x.value + bonus } : x)),
        ...setChoices({ [cardChoiceKey(card.abilityId)]: ['aplicado'], [PERMANENT]: [...new Set([...list(PERMANENT), card.abilityId])] }),
      },
      `${card.name}: +${bonus} em ${exps.filter((x) => picked.includes(x.id)).map((x) => x.name).join(' e ')}`,
    );
  const pick = (value: string, set: (v: string) => void, label: string) => (
    <Select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">—</option>
      {exps.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name} ({x.value >= 0 ? '+' : ''}
          {x.value})
        </option>
      ))}
    </Select>
  );
  return (
    <div className={s.dhCardActions}>
      <Select aria-label={`${card.name}: como aplicar`} value={mode} onChange={(e) => setMode(e.target.value as 'um' | 'dois')}>
        <option value="dois">+2 em duas Experiências</option>
        <option value="um">+3 em uma Experiência</option>
      </Select>
      {pick(a, setA, 'Primeira Experiência')}
      {mode === 'dois' && pick(b, setB, 'Segunda Experiência')}
      <Button size="sm" disabled={!ok} onClick={() => void apply()}>
        Aplicar
      </Button>
    </div>
  );
}
