/**
 * Preparação de sessão: editor livre (Markdown) e modelos estruturados —
 * agenda, eventos, NPCs, encontros e informações-chave — ligados à campanha e à sessão.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { getCampaign, listCampaigns, listSessions, saveSession, getSession } from '@/core/campaigns/repository';
import { deletePrep, getPrep, savePrep } from '@/core/gm/repository';
import { PREP_STATUS_LABEL, type PrepCheck, type PrepEncounter, type PrepStatus, type PreparationRecord } from '@/core/gm/types';
import { notify } from '@/core/notifications/notify';
import { listNpcs } from '@/core/npcs/repository';
import { systemContents } from '@/core/packages/repository';
import { Badge, Button, EmptyState, Field, MarkdownField, Select, TextInput } from '@/shared/components/uiAll';
import { CommitInput, CommitTextArea } from '@/modules/characters/components/Commit';
import { cx } from '@/shared/utilities/cx';
import { createId, normalizeSearch } from '@/shared/utilities/ids';
import { creatureType } from '@/modules/npcs/helpers';
import { creatureOf } from '@/systems/registry';
import { useGm } from '../useGm';
import s from '../gm.module.css';

export function PrepPage() {
  const { id } = useParams();
  const { system: gmSystem } = useGm();
  const prep = useLiveQuery(async () => (id ? ((await getPrep(id)) ?? null) : null), [id]);
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const campaign = useLiveQuery(async () => (prep?.campaignId ? ((await getCampaign(prep.campaignId)) ?? null) : null), [prep?.campaignId]);
  const sessions = useLiveQuery(async () => (prep?.campaignId ? listSessions(prep.campaignId) : []), [prep?.campaignId]);
  const system = campaign?.system ?? gmSystem;
  const npcs = useLiveQuery(async () => (await listNpcs()).filter((n) => n.system === system && (!n.campaignId || n.campaignId === prep?.campaignId)), [system, prep?.campaignId]);
  const creatures = useLiveQuery(async () => (await systemContents(system)).filter((c) => c.type === creatureType(system)), [system]);
  const navigate = useNavigate();
  const confirm = useConfirm();

  if (prep === undefined) return null;
  if (!prep)
    return (
      <EmptyState icon="feather" title="Preparação não encontrada" actions={<Link to="/mestre/preparacoes">Voltar</Link>}>
        <p>Ela pode ter sido excluída.</p>
      </EmptyState>
    );

  const save = async (patch: Partial<PreparationRecord>, summary: string) => {
    const cur = await getPrep(prep.id);
    if (!cur) return;
    try {
      await savePrep({ ...cur, ...patch }, `${cur.title}: ${summary}`);
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };
  const session = sessions?.find((x) => x.id === prep.sessionId);

  return (
    <>
      <div className={s.resultHead} style={{ marginBottom: 'var(--space-3)' }}>
        <div>
          <p className={s.muted} style={{ margin: 0 }}>
            <Link to="/mestre/preparacoes">Preparações</Link>
            {campaign && (
              <>
                {' · '}
                <Link to={`/campanhas/${campaign.id}?aba=preparacoes`}>{campaign.name}</Link>
              </>
            )}
            {session && campaign && (
              <>
                {' · '}
                <Link to={`/campanhas/${campaign.id}/sessoes/${session.id}`}>
                  Sessão #{session.number} {session.title}
                </Link>
              </>
            )}
          </p>
          <h2 className={s.resultTitle} style={{ fontSize: 'var(--text-xl)' }}>
            {prep.title}
          </h2>
        </div>
        <div className={s.actions}>
          <Badge tone={prep.status === 'pronta' ? 'valid' : prep.status === 'usada' ? 'default' : 'warning'}>{PREP_STATUS_LABEL[prep.status]}</Badge>
          <Button
            variant="danger"
            icon="trash"
            iconOnly
            onClick={async () => {
              if (!(await confirm({ title: 'Excluir preparação', message: <p>“{prep.title}” será removida (pode ser desfeita pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
              await deletePrep(prep);
              notify.success('Preparação excluída.');
              navigate(campaign ? `/campanhas/${campaign.id}?aba=preparacoes` : '/mestre/preparacoes');
            }}
          >
            Excluir preparação
          </Button>
        </div>
      </div>

      <div className={s.twoCol}>
        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <section className={s.panel}>
            <MarkdownField label="Anotações livres (Markdown)" rows={14} value={prep.content} onCommit={(v) => save({ content: v }, 'texto editado')} startInPreview placeholder="Cenas, ideias, falas, ganchos…" />
          </section>

          <section className={s.panel}>
            <h3 className={s.panelTitle}>
              Eventos e cenas
              <Button size="sm" icon="plus" onClick={() => save({ events: [...prep.events, { id: createId(), title: 'Novo evento', text: '' }] }, 'evento adicionado')}>
                Adicionar
              </Button>
            </h3>
            {!prep.events.length && <p className={s.muted}>Acontecimentos planejados, na ordem prevista.</p>}
            {prep.events.map((ev, i) => (
              <div key={ev.id} className={s.block}>
                <div className={s.actions}>
                  <span className={s.muted}>{i + 1}.</span>
                  <CommitInput aria-label="Título do evento" value={ev.title} maxLength={300} onCommit={(v) => save({ events: prep.events.map((x) => (x.id === ev.id ? { ...x, title: v } : x)) }, 'evento editado')} />
                  <Button size="sm" variant="ghost" icon="chevronUp" iconOnly disabled={i === 0} onClick={() => save({ events: move(prep.events, i, -1) }, 'eventos reordenados')}>
                    Subir
                  </Button>
                  <Button size="sm" variant="ghost" icon="chevronDown" iconOnly disabled={i === prep.events.length - 1} onClick={() => save({ events: move(prep.events, i, 1) }, 'eventos reordenados')}>
                    Descer
                  </Button>
                  <Button size="sm" variant="danger" icon="trash" iconOnly onClick={() => save({ events: prep.events.filter((x) => x.id !== ev.id) }, 'evento removido')}>
                    Remover {ev.title}
                  </Button>
                </div>
                <CommitTextArea aria-label={`Descrição de ${ev.title}`} rows={2} value={ev.text} onCommit={(v) => save({ events: prep.events.map((x) => (x.id === ev.id ? { ...x, text: v } : x)) }, 'evento editado')} />
              </div>
            ))}
          </section>

          <section className={s.panel}>
            <h3 className={s.panelTitle}>
              Encontros
              <Button size="sm" icon="plus" onClick={() => save({ encounters: [...prep.encounters, { id: createId(), title: `Encontro ${prep.encounters.length + 1}`, text: '', members: [] }] }, 'encontro adicionado')}>
                Adicionar
              </Button>
            </h3>
            {!prep.encounters.length && (
              <p className={s.muted}>
                Monte encontros com inimigos/NPCs da biblioteca ou criaturas dos pacotes. Sugestões aleatórias: <Link to="/mestre/geradores?g=encontros">gerador de encontros</Link>.
              </p>
            )}
            {prep.encounters.map((enc) => (
              <EncounterBlock
                key={enc.id}
                enc={enc}
                npcs={(npcs ?? []).map((n) => ({ id: n.id, name: n.name }))}
                creatures={(creatures ?? []).map((c) => ({ id: c.uid, name: c.title, nd: c.data.mechanics?.fields?.[creatureOf(system).levelField] }))}
                system={system}
                onChange={(next, summary) => save({ encounters: prep.encounters.map((x) => (x.id === enc.id ? next : x)) }, summary)}
                onRemove={() => save({ encounters: prep.encounters.filter((x) => x.id !== enc.id) }, 'encontro removido')}
              />
            ))}
          </section>
        </div>

        <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <section className={s.panel}>
            <h3 className={s.panelTitle}>Dados</h3>
            <Field label="Título" htmlFor="pp-title">
              <CommitInput id="pp-title" value={prep.title} maxLength={200} onCommit={(v) => v.trim() && save({ title: v.trim() }, 'título alterado')} />
            </Field>
            <Field label="Situação" htmlFor="pp-status">
              <Select id="pp-status" value={prep.status} onChange={(e) => save({ status: e.target.value as PrepStatus }, PREP_STATUS_LABEL[e.target.value as PrepStatus])}>
                {Object.entries(PREP_STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Campanha" htmlFor="pp-camp">
              <Select id="pp-camp" value={prep.campaignId ?? ''} onChange={(e) => save({ campaignId: e.target.value || undefined, sessionId: undefined }, e.target.value ? 'ligada a campanha' : 'sem campanha')}>
                <option value="">Nenhuma (avulsa)</option>
                {(campaigns ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            {prep.campaignId && (
              <Field label="Sessão" htmlFor="pp-ses">
                <Select
                  id="pp-ses"
                  value={prep.sessionId ?? ''}
                  onChange={async (e) => {
                    const sid = e.target.value || undefined;
                    await save({ sessionId: sid }, sid ? 'ligada a sessão' : 'sem sessão');
                    if (sid) {
                      const ses = await getSession(sid);
                      if (ses && !ses.preparationId) await saveSession({ ...ses, preparationId: prep.id }, `Sessão #${ses.number}: preparação vinculada`);
                    }
                  }}
                >
                  <option value="">Nenhuma</option>
                  {(sessions ?? []).map((x) => (
                    <option key={x.id} value={x.id}>
                      #{x.number} {x.title}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </section>

          <ChecklistPanel title="Agenda" help="O que precisa acontecer ou ser preparado." items={prep.agenda} onChange={(agenda, summary) => save({ agenda }, `agenda: ${summary}`)} />
          <ChecklistPanel title="Informações-chave" help="Pistas e revelações a entregar; marque quando forem reveladas." items={prep.keyInfo} onChange={(keyInfo, summary) => save({ keyInfo }, `informações-chave: ${summary}`)} />

          <section className={s.panel}>
            <h3 className={s.panelTitle}>NPCs</h3>
            {!npcs?.length && (
              <p className={s.muted}>
                Nenhum NPC {campaign ? 'na campanha ou na biblioteca' : 'na biblioteca'} deste sistema. <Link to="/npcs">Criar NPC</Link>
              </p>
            )}
            <div className={s.chips}>
              {(npcs ?? []).map((n) => {
                const on = prep.npcIds.includes(n.id);
                return (
                  <button key={n.id} type="button" className={cx(s.chip, on && s.chipOn)} aria-pressed={on} onClick={() => save({ npcIds: on ? prep.npcIds.filter((x) => x !== n.id) : [...prep.npcIds, n.id] }, `NPC ${n.name}`)}>
                    {n.name}
                  </button>
                );
              })}
            </div>
            {prep.npcIds.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: '1.2em' }}>
                {prep.npcIds.map((nid) => {
                  const n = npcs?.find((x) => x.id === nid);
                  return n ? (
                    <li key={nid}>
                      <Link to={`/npcs/${n.id}`}>{n.name}</Link> <span className={s.muted}>{n.role || n.concept}</span>
                    </li>
                  ) : null;
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function move<T>(arr: T[], i: number, d: number): T[] {
  const out = [...arr];
  const j = i + d;
  if (j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

function ChecklistPanel({ title, help, items, onChange }: { title: string; help: string; items: PrepCheck[]; onChange: (items: PrepCheck[], summary: string) => void }) {
  const [text, setText] = useState('');
  return (
    <section className={s.panel}>
      <h3 className={s.panelTitle}>
        {title}
        {items.length > 0 && (
          <span className={s.muted}>
            {items.filter((i) => i.done).length}/{items.length}
          </span>
        )}
      </h3>
      {!items.length && <p className={s.muted}>{help}</p>}
      {items.map((it, i) => (
        <div key={it.id} className={s.check}>
          <input type="checkbox" checked={it.done} aria-label={`Concluído: ${it.text}`} onChange={(e) => onChange(items.map((x) => (x.id === it.id ? { ...x, done: e.target.checked } : x)), e.target.checked ? 'item concluído' : 'item reaberto')} />
          <span className={cx(it.done && s.done)}>{it.text}</span>
          <span className={s.actions}>
            <Button size="sm" variant="ghost" icon="chevronUp" iconOnly disabled={i === 0} onClick={() => onChange(move(items, i, -1), 'reordenada')}>
              Subir
            </Button>
            <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => onChange(items.filter((x) => x.id !== it.id), 'item removido')}>
              Remover {it.text}
            </Button>
          </span>
        </div>
      ))}
      <form
        className={s.actions}
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onChange([...items, { id: createId(), text: text.trim(), done: false }], 'item adicionado');
          setText('');
        }}
      >
        <TextInput aria-label={`Novo item: ${title}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Novo item" />
        <Button size="sm" type="submit" icon="plus" disabled={!text.trim()}>
          Adicionar
        </Button>
      </form>
    </section>
  );
}

function EncounterBlock({
  enc,
  npcs,
  creatures,
  system,
  onChange,
  onRemove,
}: {
  enc: PrepEncounter;
  npcs: { id: string; name: string }[];
  creatures: { id: string; name: string; nd?: unknown }[];
  system: string;
  onChange: (e: PrepEncounter, summary: string) => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState(1);
  const listId = `enc-opts-${enc.id}`;
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const key = normalizeSearch(n);
    const npc = npcs.find((x) => normalizeSearch(x.name) === key);
    const cr = !npc ? creatures.find((x) => normalizeSearch(x.name) === key || normalizeSearch(`${x.name} (${creatureOf(system).levelLabel} ${String(x.nd)})`) === key) : undefined;
    const ref = npc ? { type: 'npc' as const, id: npc.id } : cr ? { type: 'conteudo' as const, id: cr.id } : undefined;
    onChange({ ...enc, members: [...enc.members, { id: createId(), ref, name: npc?.name ?? cr?.name ?? n, qty: Math.max(1, qty) }] }, `${n} no encontro`);
    setName('');
    setQty(1);
  };
  return (
    <div className={s.block}>
      <div className={s.actions}>
        <CommitInput aria-label="Título do encontro" value={enc.title} maxLength={300} onCommit={(v) => onChange({ ...enc, title: v }, 'encontro renomeado')} />
        <Button size="sm" variant="danger" icon="trash" iconOnly onClick={onRemove}>
          Remover {enc.title}
        </Button>
      </div>
      {enc.members.map((m) => (
        <div key={m.id} className={s.member}>
          <TextInput
            type="number"
            min={1}
            max={999}
            aria-label={`Quantidade de ${m.name}`}
            value={m.qty}
            onChange={(e) => onChange({ ...enc, members: enc.members.map((x) => (x.id === m.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)) }, `quantidade de ${m.name}`)}
          />
          <span>
            {m.ref?.type === 'npc' ? <Link to={`/npcs/${m.ref.id}`}>{m.name}</Link> : m.ref?.type === 'conteudo' ? <Link to={`/regras/${system}/assunto/${encodeURIComponent(m.ref.id)}`}>{m.name}</Link> : m.name}
            {!m.ref && <span className={s.muted}> (livre)</span>}
          </span>
          <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => onChange({ ...enc, members: enc.members.filter((x) => x.id !== m.id) }, `${m.name} removido do encontro`)}>
            Remover {m.name}
          </Button>
        </div>
      ))}
      <form
        className={s.member}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <TextInput type="number" min={1} max={999} aria-label="Quantidade" value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} />
        <TextInput list={listId} aria-label="Criatura ou NPC" placeholder="Inimigo, NPC ou criatura dos pacotes" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        <Button size="sm" type="submit" icon="plus" disabled={!name.trim()}>
          Adicionar
        </Button>
        <datalist id={listId}>
          {npcs.map((n) => (
            <option key={n.id} value={n.name} />
          ))}
          {creatures.map((c) => (
            <option key={c.id} value={c.name}>
              {c.nd !== undefined ? `${creatureOf(system).levelLabel} ${String(c.nd)}` : ''}
            </option>
          ))}
        </datalist>
      </form>
      <CommitTextArea aria-label={`Notas de ${enc.title}`} rows={2} value={enc.text} placeholder="Terreno, táticas, gatilhos…" onCommit={(v) => onChange({ ...enc, text: v }, 'notas do encontro')} />
    </div>
  );
}
