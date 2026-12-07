/**
 * Adicionar combatentes: personagens (com sincronização opcional com a ficha),
 * NPCs/inimigos, criaturas dos pacotes ou combatentes avulsos.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useSettings } from '@/app/providers/SettingsProvider';
import { listCharacters } from '@/core/characters/repository';
import { loadSystemRules } from '@/core/characters/systemRules';
import { combatantFromCharacter, combatantFromContent, combatantFromNpc, freeCombatant } from '@/core/combat/repository';
import { SIDE_LABEL, type Combatant, type CombatRecord, type CombatSide } from '@/core/combat/types';
import { listNpcs } from '@/core/npcs/repository';
import { notify } from '@/core/notifications/notify';
import { creatureOf, resolveSystem } from '@/systems/registry';
import { Button, Checkbox, Dialog, Field, SearchInput, Select, Tabs, TextInput } from '@/shared/components/uiAll';
import { useResolvedNpcs } from '@/modules/npcs/helpers';
import s from '../combat.module.css';

type Tab = 'personagens' | 'npcs' | 'criaturas' | 'avulso';

export function AddCombatantDialog({ combat, open, onClose, onAdd }: { combat: CombatRecord; open: boolean; onClose: () => void; onAdd: (list: Combatant[], label: string) => void }) {
  const [tab, setTab] = useState<Tab>('personagens');
  const [side, setSide] = useState<CombatSide>('inimigo');
  const [query, setQuery] = useState('');
  const [qty, setQty] = useState(1);
  return (
    <Dialog title="Adicionar combatentes" open={open} onClose={onClose} wide footer={<Button onClick={onClose}>Fechar</Button>}>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'personagens', label: 'Personagens' },
          { id: 'npcs', label: 'NPCs' },
          { id: 'criaturas', label: 'Criaturas' },
          { id: 'avulso', label: 'Avulso' },
        ]}
      />
      <div className={s.formGrid}>
        {tab !== 'avulso' && <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} />}
        {tab !== 'personagens' && (
          <Field label="Lado" htmlFor="ac-side">
            <Select id="ac-side" value={side} onChange={(e) => setSide(e.target.value as CombatSide)}>
              {(Object.keys(SIDE_LABEL) as CombatSide[]).map((x) => (
                <option key={x} value={x}>
                  {SIDE_LABEL[x]}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {(tab === 'npcs' || tab === 'criaturas') && (
          <Field label="Quantidade" htmlFor="ac-qty" help="Cópias numeradas (ex.: Goblin 1, Goblin 2).">
            <TextInput id="ac-qty" type="number" min={1} max={30} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
          </Field>
        )}
      </div>
      {tab === 'personagens' && <CharactersTab combat={combat} query={query} onAdd={onAdd} />}
      {tab === 'npcs' && <NpcsTab combat={combat} query={query} side={side} qty={qty} onAdd={onAdd} />}
      {tab === 'criaturas' && <CreaturesTab combat={combat} query={query} side={side} qty={qty} onAdd={onAdd} />}
      {tab === 'avulso' && <FreeTab combat={combat} side={side} onAdd={onAdd} />}
    </Dialog>
  );
}

const match = (q: string, ...texts: (string | undefined)[]) => !q.trim() || texts.some((t) => t?.toLowerCase().includes(q.trim().toLowerCase()));

/** Cria `qty` cópias numeradas (quando há mais de uma ou já existe alguém com o nome). */
function numbered(combat: CombatRecord, make: (name: string) => Combatant, name: string, qty: number): Combatant[] {
  const existing = combat.combatants.filter((c) => c.name === name || c.name.startsWith(`${name} `)).length;
  if (qty === 1 && !existing) return [make(name)];
  return Array.from({ length: qty }, (_, i) => make(`${name} ${existing + i + 1}`));
}

function CharactersTab({ combat, query, onAdd }: { combat: CombatRecord; query: string; onAdd: (l: Combatant[], label: string) => void }) {
  const { settings } = useSettings();
  const chars = useLiveQuery(() => listCharacters(), []);
  const [sync, setSync] = useState(true);
  const list = (chars ?? []).filter((c) => c.kind === 'character' && c.system === combat.system && match(query, c.name, c.player));
  const inCombat = new Set(combat.combatants.flatMap((c) => (c.source.type === 'personagem' ? [c.source.id] : [])));
  const sorted = [...list].sort((a, b) => Number(b.campaignId === combat.campaignId && !!combat.campaignId) - Number(a.campaignId === combat.campaignId && !!combat.campaignId));
  const add = async (ids: string[]) => {
    const rules = await loadSystemRules(combat.system);
    const support = resolveSystem(combat.system).character;
    const out: Combatant[] = [];
    for (const id of ids) {
      const c = list.find((x) => x.id === id)!;
      let sheet = null;
      try {
        sheet = support ? support.computeSheet(c, rules, { missing: settings.rules.missingVariables }) : null;
      } catch {
        sheet = null;
      }
      out.push(combatantFromCharacter(c, sheet, sync));
    }
    onAdd(out, out.map((x) => x.name).join(', '));
  };
  if (!resolveSystem(combat.system).character) return <p className={s.muted}>Este sistema ainda não tem fichas de personagem no Mímir. Use “Avulso” para os personagens dos jogadores.</p>;
  const campaignChars = sorted.filter((c) => combat.campaignId && c.campaignId === combat.campaignId && !inCombat.has(c.id));
  return (
    <>
      <div className={s.actions}>
        <Checkbox label="Sincronizar PV, recursos e condições com a ficha" checked={sync} onChange={(e) => setSync(e.target.checked)} />
        {campaignChars.length > 0 && (
          <Button size="sm" icon="users" onClick={() => add(campaignChars.map((c) => c.id))}>
            Adicionar os {campaignChars.length} da campanha
          </Button>
        )}
      </div>
      {!sorted.length && <p className={s.muted}>Nenhum personagem deste sistema.</p>}
      <ul className={s.pickList}>
        {sorted.map((c) => (
          <li key={c.id} className={s.pickItem}>
            <span>
              {c.name} <span className={s.muted}>{[c.player, `nível ${c.level}`, c.campaignId === combat.campaignId && combat.campaignId ? 'desta campanha' : ''].filter(Boolean).join(' · ')}</span>
            </span>
            <Button size="sm" icon="plus" disabled={inCombat.has(c.id)} onClick={() => add([c.id])}>
              {inCombat.has(c.id) ? 'No combate' : 'Adicionar'}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

function NpcsTab({ combat, query, side, qty, onAdd }: { combat: CombatRecord; query: string; side: CombatSide; qty: number; onAdd: (l: Combatant[], label: string) => void }) {
  const npcs = useLiveQuery(() => listNpcs(), []);
  const mine = (npcs ?? []).filter((n) => n.system === combat.system && (!n.campaignId || n.campaignId === combat.campaignId));
  const resolved = useResolvedNpcs(mine);
  const list = mine.filter((n) => match(query, resolved?.get(n.id)?.npc.name ?? n.name, n.role));
  if (!list.length) return <p className={s.muted}>Nenhum NPC ou inimigo deste sistema (na biblioteca pessoal ou nesta campanha).</p>;
  return (
    <ul className={s.pickList}>
      {list.map((n) => {
        const r = resolved?.get(n.id)?.npc ?? n;
        return (
          <li key={n.id} className={s.pickItem}>
            <span>
              {r.name} <span className={s.muted}>{[n.kind === 'inimigo' ? 'Inimigo' : 'NPC', r.mode === 'avancada' ? 'ficha avançada' : 'ficha simples', n.campaignId ? 'da campanha' : ''].filter(Boolean).join(' · ')}</span>
            </span>
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                const made = numbered(combat, (name) => ({ ...combatantFromNpc({ ...r, id: n.id }, side), name }), r.name, qty);
                onAdd(made, made.map((x) => x.name).join(', '));
              }}
            >
              Adicionar
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function CreaturesTab({ combat, query, side, qty, onAdd }: { combat: CombatRecord; query: string; side: CombatSide; qty: number; onAdd: (l: Combatant[], label: string) => void }) {
  const rules = useLiveQuery(() => loadSystemRules(combat.system), [combat.system]);
  const cr = creatureOf(combat.system);
  const list = (rules?.contents ?? []).filter((c) => c.type === cr.type && match(query, c.title, ...(c.data.tags ?? []))).slice(0, 200);
  if (rules && !list.length) return <p className={s.muted}>Os pacotes ativos deste sistema não têm criaturas{query ? ' com esse nome' : ''}.</p>;
  return (
    <ul className={s.pickList}>
      {list.map((c) => {
        const lvl = c.data.mechanics?.fields?.[cr.levelField];
        return (
          <li key={c.uid} className={s.pickItem}>
            <span>
              {c.title} {lvl !== undefined && <span className={s.muted}>{`${cr.levelLabel} ${String(lvl)}`}</span>}
            </span>
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                const made = numbered(combat, (name) => combatantFromContent(c, side, name), c.title, qty);
                onAdd(made, made.map((x) => x.name).join(', '));
              }}
            >
              Adicionar
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function FreeTab({ combat, side, onAdd }: { combat: CombatRecord; side: CombatSide; onAdd: (l: Combatant[], label: string) => void }) {
  const adapter = resolveSystem(combat.system);
  const labels = adapter.combat?.trackers.map((k) => adapter.entryTypes.find((t) => t.id === adapter.creature?.type)?.fields.find((f) => f.key === k)?.label ?? k) ?? ['PV'];
  const [name, setName] = useState('');
  const [values, setValues] = useState<string[]>(labels.map(() => ''));
  const [qty, setQty] = useState(1);
  const add = () => {
    if (!name.trim()) return notify.warning('Informe um nome.');
    const trackers = labels.map((label, i) => ({ label, max: values[i]?.trim() ? Number(values[i]) : null })).filter((t) => t.max !== null && Number.isFinite(t.max));
    const made = numbered(combat, (n) => freeCombatant(combat.system, n, side, trackers), name.trim(), qty);
    onAdd(made, made.map((x) => x.name).join(', '));
    setName('');
  };
  return (
    <div className={s.formGrid}>
      <Field label="Nome" htmlFor="fr-name">
        <TextInput id="fr-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} onKeyDown={(e) => e.key === 'Enter' && add()} />
      </Field>
      {labels.map((l, i) => (
        <Field key={l} label={`${l} (máximo)`} htmlFor={`fr-t${i}`}>
          <TextInput id={`fr-t${i}`} type="number" value={values[i] ?? ''} onChange={(e) => setValues((v) => v.map((x, j) => (j === i ? e.target.value : x)))} />
        </Field>
      ))}
      <Field label="Quantidade" htmlFor="fr-qty">
        <TextInput id="fr-qty" type="number" min={1} max={30} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
      </Field>
      <Button variant="primary" icon="plus" onClick={add}>
        Adicionar
      </Button>
    </div>
  );
}
