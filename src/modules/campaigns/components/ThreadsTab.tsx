import { useState } from 'react';
import { Link } from 'react-router-dom';
import { newThread } from '@/core/campaigns/repository';
import { THREAD_KIND_LABEL, THREAD_KIND_PLURAL, THREAD_STATUS_LABEL, type CampaignThread, type ThreadKind, type ThreadStatus } from '@/core/campaigns/types';
import { Badge, Button, Field, Select, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { CommitInput, CommitTextArea } from '@/modules/characters/components/Commit';
import { cx } from '@/shared/utilities/cx';
import { normalizeSearch } from '@/shared/utilities/ids';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export function ThreadsTab(ctx: CampaignCtx) {
  return <ThreadList {...ctx} />;
}

/** Lista de registros da campanha; com `sessionId`, mostra/cria registros daquela sessão. */
export function ThreadList({ campaign: c, update, sessions, npcs, sessionId }: CampaignCtx & { sessionId?: string }) {
  const [kind, setKind] = useState<'' | ThreadKind>('');
  const [status, setStatus] = useState<'' | ThreadStatus>(sessionId ? '' : 'aberta');
  const [query, setQuery] = useState('');
  const [newKind, setNewKind] = useState<ThreadKind>('pista');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const q = normalizeSearch(query);
  const list = c.threads
    .filter((t) => (!sessionId || t.sessionIds.includes(sessionId)) && (!kind || t.kind === kind) && (!status || t.status === status) && (!q || normalizeSearch(`${t.title} ${t.text}`).includes(q)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const patch = (id: string, p: Partial<CampaignThread>, summary: string) => update({ threads: c.threads.map((t) => (t.id === id ? { ...t, ...p } : t)) }, summary);
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const counts = Object.fromEntries((Object.keys(THREAD_KIND_LABEL) as ThreadKind[]).map((k) => [k, c.threads.filter((t) => t.kind === k && t.status === 'aberta').length]));

  return (
    <div className={uiStyles.stack}>
      {!sessionId && (
        <div className={s.chips}>
          {(Object.keys(THREAD_KIND_PLURAL) as ThreadKind[]).map((k) => (
            <button key={k} type="button" className={cx(s.chip, kind === k && s.chipOn)} onClick={() => setKind(kind === k ? '' : k)} aria-pressed={kind === k}>
              {THREAD_KIND_PLURAL[k]} <Badge>{counts[k]}</Badge>
            </button>
          ))}
        </div>
      )}

      <form
        className={s.panel}
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const t = newThread({ kind: newKind, title: title.trim().slice(0, 300), text: text.trim(), sessionIds: sessionId ? [sessionId] : [] });
          void update({ threads: [...c.threads, t] }, `${THREAD_KIND_LABEL[newKind]} registrada: ${t.title}`);
          setTitle('');
          setText('');
        }}
      >
        <div className={s.inlineForm}>
          <Field label="Tipo" htmlFor={`th-kind-${sessionId ?? 'c'}`}>
            <Select id={`th-kind-${sessionId ?? 'c'}`} value={newKind} onChange={(e) => setNewKind(e.target.value as ThreadKind)}>
              {Object.entries(THREAD_KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Título" htmlFor={`th-title-${sessionId ?? 'c'}`}>
            <TextInput id={`th-title-${sessionId ?? 'c'}`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
          </Field>
          <Button type="submit" variant="primary" icon="plus" disabled={!title.trim()}>
            Registrar
          </Button>
        </div>
        <Field label="Detalhes (opcional)" htmlFor={`th-text-${sessionId ?? 'c'}`}>
          <TextArea id={`th-text-${sessionId ?? 'c'}`} rows={2} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </form>

      <div className={s.toolbar}>
        <Select aria-label="Filtrar registros por situação" value={status} onChange={(e) => setStatus(e.target.value as '' | ThreadStatus)} style={{ width: 'auto' }}>
          <option value="">Todas as situações</option>
          {Object.entries(THREAD_STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        {!sessionId && (
          <TextInput aria-label="Buscar registros" placeholder="Buscar registros" value={query} onChange={(e) => setQuery(e.target.value)} style={{ maxWidth: 280 }} />
        )}
      </div>

      {!list.length && <p className={uiStyles.muted}>Nenhum registro{sessionId ? ' nesta sessão' : ''}.</p>}
      <ul className={s.list}>
        {list.map((t) => {
          const open = expanded === t.id;
          return (
            <li key={t.id} className={cx(s.item, t.status !== 'aberta' && s.dim)}>
              <div className={s.itemHead}>
                <span className={s.badges}>
                  <Badge tone={t.kind === 'missao' ? 'accent' : t.kind === 'consequencia' ? 'warning' : 'default'}>{THREAD_KIND_LABEL[t.kind]}</Badge>
                  <span className={s.itemTitle}>{t.title}</span>
                </span>
                <span className={s.actions}>
                  <Select aria-label={`Situação de ${t.title}`} value={t.status} onChange={(e) => patch(t.id, { status: e.target.value as ThreadStatus }, `${t.title}: ${THREAD_STATUS_LABEL[e.target.value as ThreadStatus]}`)} style={{ width: 'auto' }}>
                    {Object.entries(THREAD_STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                  <Button size="sm" variant="ghost" icon={open ? 'chevronUp' : 'chevronDown'} onClick={() => setExpanded(open ? null : t.id)} aria-expanded={open}>
                    {open ? 'Fechar' : 'Detalhes'}
                  </Button>
                </span>
              </div>
              {!open && t.text && <p className={s.itemText}>{t.text}</p>}
              {!open && t.sessionIds.length > 0 && (
                <span className={uiStyles.muted}>
                  Sessões:{' '}
                  {t.sessionIds
                    .map((id) => sessions.find((x) => x.id === id))
                    .filter(Boolean)
                    .map((x, i) => (
                      <span key={x!.id}>
                        {i > 0 && ', '}
                        <Link to={`/campanhas/${c.id}/sessoes/${x!.id}`}>#{x!.number}</Link>
                      </span>
                    ))}
                </span>
              )}
              {open && (
                <div className={uiStyles.stack}>
                  <Field label="Título" htmlFor={`tt-${t.id}`}>
                    <CommitInput id={`tt-${t.id}`} value={t.title} onCommit={(v) => v.trim() && patch(t.id, { title: v.trim() }, 'Registro renomeado')} />
                  </Field>
                  <Field label="Detalhes" htmlFor={`tx-${t.id}`}>
                    <CommitTextArea id={`tx-${t.id}`} rows={4} value={t.text} onCommit={(v) => patch(t.id, { text: v }, `${t.title}: detalhes editados`)} />
                  </Field>
                  <div>
                    <span className={uiStyles.muted}>Sessões em que apareceu</span>
                    <div className={s.chips}>
                      {sessions.map((x) => (
                        <button key={x.id} type="button" className={cx(s.chip, t.sessionIds.includes(x.id) && s.chipOn)} aria-pressed={t.sessionIds.includes(x.id)} onClick={() => patch(t.id, { sessionIds: toggle(t.sessionIds, x.id) }, `${t.title}: sessões alteradas`)}>
                          #{x.number}
                        </button>
                      ))}
                      {!sessions.length && <span className={uiStyles.muted}>Sem sessões.</span>}
                    </div>
                  </div>
                  <div>
                    <span className={uiStyles.muted}>NPCs envolvidos</span>
                    <div className={s.chips}>
                      {npcs.map((n) => (
                        <button key={n.id} type="button" className={cx(s.chip, t.npcIds.includes(n.id) && s.chipOn)} aria-pressed={t.npcIds.includes(n.id)} onClick={() => patch(t.id, { npcIds: toggle(t.npcIds, n.id) }, `${t.title}: NPCs alterados`)}>
                          {n.name}
                        </button>
                      ))}
                      {!npcs.length && <span className={uiStyles.muted}>Sem NPCs na campanha.</span>}
                    </div>
                  </div>
                  <div>
                    <span className={uiStyles.muted}>Relacionado a</span>
                    <div className={s.chips}>
                      {c.threads
                        .filter((o) => o.id !== t.id)
                        .map((o) => (
                          <button key={o.id} type="button" className={cx(s.chip, t.relatedIds.includes(o.id) && s.chipOn)} aria-pressed={t.relatedIds.includes(o.id)} onClick={() => patch(t.id, { relatedIds: toggle(t.relatedIds, o.id) }, `${t.title}: relações alteradas`)}>
                            {THREAD_KIND_LABEL[o.kind]}: {o.title}
                          </button>
                        ))}
                    </div>
                  </div>
                  <div className={s.actions}>
                    <Button size="sm" variant="danger" icon="trash" onClick={() => update({ threads: c.threads.filter((x) => x.id !== t.id).map((x) => ({ ...x, relatedIds: x.relatedIds.filter((r) => r !== t.id) })) }, `Registro "${t.title}" excluído`)}>
                      Excluir registro
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
