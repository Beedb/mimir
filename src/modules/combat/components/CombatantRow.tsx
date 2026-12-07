/**
 * Linha de um combatente: iniciativa, recursos (dano/cura), condições e efeitos
 * com duração, estado (fora de combate, oculto) e anotações.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { loadSystemRules } from '@/core/characters/systemRules';
import * as E from '@/core/combat/engine';
import type { CombatDraft } from '@/core/combat/repository';
import { SIDE_LABEL, type CombatEffect, type Combatant, type CombatRecord, type CombatSide, type TickMoment } from '@/core/combat/types';
import { rollFormula } from '@/core/rules-engine';
import { notify } from '@/core/notifications/notify';
import { createId } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import { Badge, Button, Checkbox, Dialog, Field, Select, TextArea, TextInput } from '@/shared/components/uiAll';
import s from '../combat.module.css';

type Commit = (fn: (c: CombatRecord) => CombatDraft, summary: string) => Promise<void>;

export function CombatantRow({ combat, combatant: x, active, first, last, commit }: { combat: CombatRecord; combatant: Combatant; active: boolean; first: boolean; last: boolean; commit: Commit }) {
  const [effectOpen, setEffectOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [initText, setInitText] = useState<string | null>(null);
  const upd = (fn: (c: Combatant) => Combatant, summary: string, log?: string) =>
    commit((c) => {
      const next = E.updateCombatant(c, x.id, fn);
      return log ? E.logLine(next, log) : next;
    }, summary);
  const sourceLink =
    x.source.type === 'personagem' ? `/personagens/${x.source.id}` : x.source.type === 'npc' ? `/npcs/${x.source.id}` : x.source.type === 'conteudo' ? `/regras/${combat.system}/assunto/${encodeURIComponent(x.source.id)}` : null;
  const saveInit = () => {
    if (initText === null) return;
    const v = initText.trim() === '' ? null : Number(initText.replace(',', '.'));
    setInitText(null);
    if (v !== null && !Number.isFinite(v)) return notify.warning('Iniciativa inválida.');
    if (v === x.initiative) return;
    void commit((c) => E.applyOrder(E.updateCombatant(c, x.id, (y) => ({ ...y, initiative: v }))), `Iniciativa de ${x.name}`);
  };

  return (
    <li className={cx(s.row, active && s.rowActive, x.defeated && s.rowDefeated)} data-side={x.side} aria-current={active ? 'step' : undefined}>
      <div className={s.rowHead}>
        {combat.initiativeMode !== 'livre' && (
          <TextInput
            className={s.init}
            aria-label={`Iniciativa de ${x.name}`}
            inputMode="numeric"
            value={initText ?? (x.initiative === null ? '' : String(x.initiative))}
            placeholder="—"
            onChange={(e) => setInitText(e.target.value)}
            onBlur={saveInit}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        )}
        {combat.initiativeMode === 'rolagem' && x.initiativeFormula && (
          <Button
            size="sm"
            variant="ghost"
            icon="dice"
            iconOnly
            title={`Rolar ${x.initiativeFormula}`}
            onClick={() => {
              try {
                const r = rollFormula(x.initiativeFormula);
                void commit((c) => E.applyOrder(E.logLine(E.updateCombatant(c, x.id, (y) => ({ ...y, initiative: r.total })), `Iniciativa de ${x.name}: ${r.total} (${x.initiativeFormula}).`)), `Iniciativa de ${x.name}`);
              } catch (e) {
                notify.warning(`Fórmula inválida: ${(e as Error).message}`);
              }
            }}
          >
            Rolar iniciativa ({x.initiativeFormula})
          </Button>
        )}
        <span className={s.rowName}>
          {sourceLink ? <Link to={sourceLink}>{x.name}</Link> : x.name}
          {x.hidden && (
            <>
              {' '}
              <Badge tone="warning">oculto</Badge>
            </>
          )}
          {x.defeated && (
            <>
              {' '}
              <Badge tone="invalid">fora de combate</Badge>
            </>
          )}
          {x.source.type === 'personagem' && x.source.sync && (
            <>
              {' '}
              <Badge tone="valid" title="Recursos e condições são gravados na ficha">sincronizado</Badge>
            </>
          )}
        </span>
        <Select
          aria-label={`Lado de ${x.name}`}
          value={x.side}
          onChange={(e) => void upd((y) => ({ ...y, side: e.target.value as CombatSide }), `Lado de ${x.name}`)}
          style={{ width: 'auto' }}
        >
          {(Object.keys(SIDE_LABEL) as CombatSide[]).map((k) => (
            <option key={k} value={k}>
              {SIDE_LABEL[k]}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="ghost" icon="chevronUp" iconOnly disabled={first} onClick={() => void commit((c) => E.move(c, x.id, -1), `Ordem de ${x.name}`)}>
          Subir
        </Button>
        <Button size="sm" variant="ghost" icon="chevronDown" iconOnly disabled={last} onClick={() => void commit((c) => E.move(c, x.id, 1), `Ordem de ${x.name}`)}>
          Descer
        </Button>
      </div>
      {x.stats.length > 0 && <div className={s.stats}>{x.stats.map((st) => `${st.label} ${st.value}`).join(' · ')}</div>}
      {x.trackers.length > 0 && (
        <div className={s.trackers}>
          {x.trackers.map((t) => (
            <Tracker key={t.key} combatant={x} trackerKey={t.key} upd={upd} />
          ))}
        </div>
      )}
      <div className={s.effects}>
        {x.effects.map((e) => (
          <span key={e.id} className={s.effect} title={e.note}>
            {e.uid ? <Link to={`/regras/${combat.system}/assunto/${encodeURIComponent(e.uid)}`}>{e.name}</Link> : e.name}
            {e.rounds !== undefined && <span className={s.muted}>{e.rounds}r</span>}
            <button type="button" aria-label={`Remover ${e.name} de ${x.name}`} onClick={() => void upd((y) => ({ ...y, effects: y.effects.filter((z) => z.id !== e.id) }), `${e.name} removido de ${x.name}`, `${e.name} removido de ${x.name}.`)}>
              ×
            </button>
          </span>
        ))}
        <Button size="sm" variant="ghost" icon="plus" onClick={() => setEffectOpen(true)}>
          Condição/efeito
        </Button>
        <Button size="sm" variant="ghost" icon="note" onClick={() => setNotesOpen((v) => !v)} aria-expanded={notesOpen}>
          Anotações{x.notes ? ' •' : ''}
        </Button>
        <Checkbox
          label="Fora de combate"
          checked={x.defeated}
          onChange={(e) => void upd((y) => ({ ...y, defeated: e.target.checked }), `${x.name}: ${e.target.checked ? 'fora de combate' : 'de volta'}`, e.target.checked ? `${x.name} está fora de combate.` : `${x.name} voltou ao combate.`)}
        />
        <Checkbox label="Oculto" checked={x.hidden} onChange={(e) => void upd((y) => ({ ...y, hidden: e.target.checked }), `${x.name}: ${e.target.checked ? 'oculto' : 'visível'}`)} />
        <Button
          size="sm"
          variant="ghost"
          icon="x"
          iconOnly
          onClick={() => void commit((c) => E.logLine(E.removeCombatant(c, x.id), `${x.name} saiu do combate.`), `${x.name} removido do combate`)}
        >
          Remover {x.name}
        </Button>
      </div>
      {notesOpen && <NotesEditor combatant={x} upd={upd} />}
      <EffectDialog open={effectOpen} onClose={() => setEffectOpen(false)} combat={combat} target={x} onSave={(e) => void upd((y) => ({ ...y, effects: [...y.effects, e] }), `${e.name} em ${x.name}`, `${x.name}: ${e.name}${e.rounds ? ` (${e.rounds} rodada(s))` : ''}.`)} />
    </li>
  );
}

function Tracker({ combatant: x, trackerKey, upd }: { combatant: Combatant; trackerKey: string; upd: (fn: (c: Combatant) => Combatant, summary: string, log?: string) => Promise<void> }) {
  const t = x.trackers.find((y) => y.key === trackerKey)!;
  const [amount, setAmount] = useState('');
  const apply = (kind: 'dano' | 'cura' | 'temp') => {
    let n: number;
    try {
      n = amount.trim() ? rollFormula(amount.trim()).total : NaN;
    } catch {
      n = NaN;
    }
    if (!Number.isFinite(n) || n < 0) return notify.warning('Informe um número ou fórmula (ex.: 7 ou 2d6+3).');
    setAmount('');
    const label = `${t.label} de ${x.name}`;
    const rolled = /d/i.test(amount) ? ` (${amount.trim()})` : '';
    if (kind === 'dano') return upd((y) => ({ ...y, trackers: y.trackers.map((z) => (z.key === t.key ? E.damage(z, n) : z)) }), label, `${x.name} perdeu ${n} ${t.label}${rolled}.`);
    if (kind === 'cura') return upd((y) => ({ ...y, trackers: y.trackers.map((z) => (z.key === t.key ? E.heal(z, n) : z)) }), label, `${x.name} recuperou ${n} ${t.label}${rolled}.`);
    return upd((y) => ({ ...y, trackers: y.trackers.map((z) => (z.key === t.key ? { ...z, temp: n } : z)) }), label, `${x.name}: ${t.label} temporário = ${n}.`);
  };
  const low = t.max !== null && t.max > 0 && t.current <= Math.floor(t.max / 4);
  return (
    <span className={s.tracker} role="group" aria-label={`${t.label} de ${x.name}`}>
      <strong>{t.label}</strong>
      <span className={cx(s.trackerValue, (low || t.current <= 0) && s.trackerLow)}>
        {t.current}
        {t.max !== null ? `/${t.max}` : ''}
        {t.temp ? ` +${t.temp}` : ''}
      </span>
      <TextInput className={s.amount} aria-label={`Valor para ${t.label} de ${x.name}`} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" mono onKeyDown={(e) => e.key === 'Enter' && apply('dano')} />
      <Button size="sm" onClick={() => apply('dano')} title="Dano/gasto (Enter): consome primeiro o temporário">
        −
      </Button>
      <Button size="sm" onClick={() => apply('cura')} title="Recuperar (limitado ao máximo)">
        +
      </Button>
      <Button size="sm" variant="ghost" onClick={() => apply('temp')} title="Definir valor temporário">
        temp
      </Button>
    </span>
  );
}

function NotesEditor({ combatant: x, upd }: { combatant: Combatant; upd: (fn: (c: Combatant) => Combatant, summary: string) => Promise<void> }) {
  const [text, setText] = useState(x.notes);
  return (
    <TextArea
      aria-label={`Anotações de ${x.name}`}
      rows={2}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== x.notes && void upd((y) => ({ ...y, notes: text }), `Anotações de ${x.name}`)}
    />
  );
}

function EffectDialog({ open, onClose, combat, target, onSave }: { open: boolean; onClose: () => void; combat: CombatRecord; target: Combatant; onSave: (e: CombatEffect) => void }) {
  const rules = useLiveQuery(() => (open ? loadSystemRules(combat.system) : undefined), [open, combat.system]);
  const conditions = (rules?.contents ?? []).filter((c) => c.type === 'condicao').sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  const [uid, setUid] = useState('');
  const [name, setName] = useState('');
  const [rounds, setRounds] = useState('');
  const [tick, setTick] = useState<TickMoment>('fim');
  const [owner, setOwner] = useState('');
  const [note, setNote] = useState('');
  const save = () => {
    const cond = conditions.find((c) => c.uid === uid);
    const n = (name.trim() || cond?.title || '').slice(0, 200);
    if (!n) return notify.warning('Escolha uma condição ou dê um nome ao efeito.');
    const r = rounds.trim() ? Math.floor(Number(rounds)) : undefined;
    if (r !== undefined && (!Number.isFinite(r) || r < 1)) return notify.warning('Duração inválida.');
    onSave({ id: createId(), name: n, uid: cond?.uid, note: note.trim() || undefined, rounds: r, tick: r ? tick : undefined, ownerId: r && owner && owner !== target.id ? owner : undefined });
    setUid('');
    setName('');
    setRounds('');
    setNote('');
    onClose();
  };
  return (
    <Dialog
      title={`Condição ou efeito em ${target.name}`}
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save}>
            Aplicar
          </Button>
        </>
      }
    >
      <Field label="Condição dos pacotes" htmlFor="ef-cond" help={rules && !conditions.length ? 'Os pacotes ativos deste sistema não têm condições — use um nome livre.' : undefined}>
        <Select id="ef-cond" value={uid} onChange={(e) => setUid(e.target.value)}>
          <option value="">— nenhuma (efeito livre) —</option>
          {conditions.map((c) => (
            <option key={c.uid} value={c.uid}>
              {c.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Nome (efeito livre ou para renomear)" htmlFor="ef-name">
        <TextInput id="ef-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="Ex.: Abençoado" />
      </Field>
      <div className={s.formGrid}>
        <Field label="Duração (rodadas)" htmlFor="ef-rounds" help="Vazio: até ser removido.">
          <TextInput id="ef-rounds" type="number" min={1} value={rounds} onChange={(e) => setRounds(e.target.value)} />
        </Field>
        <Field label="Desconta no" htmlFor="ef-tick">
          <Select id="ef-tick" value={tick} onChange={(e) => setTick(e.target.value as TickMoment)} disabled={!rounds.trim()}>
            <option value="fim">fim do turno</option>
            <option value="inicio">início do turno</option>
          </Select>
        </Field>
        <Field label="Turno de" htmlFor="ef-owner">
          <Select id="ef-owner" value={owner || target.id} onChange={(e) => setOwner(e.target.value)} disabled={!rounds.trim()}>
            {combat.combatants.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.id === target.id ? ' (alvo)' : ''}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Observação" htmlFor="ef-note">
        <TextInput id="ef-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
    </Dialog>
  );
}
