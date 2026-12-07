/**
 * Sessão: diário livre, registro estruturado (resumo, presença, personagens,
 * NPCs envolvidos, recompensas), notas e registros (pistas, decisões,
 * consequências, missões) — tudo ligado à campanha.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { deleteSession, getSession, saveSession } from '@/core/campaigns/repository';
import { SESSION_STATUS_LABEL, THREAD_KIND_LABEL, type SessionRecord, type SessionStatus } from '@/core/campaigns/types';
import { newPrep, savePrep } from '@/core/gm/repository';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, EmptyState, Field, MarkdownField, Select, uiStyles } from '@/shared/components/uiAll';
import { CommitInput, CommitTextArea } from '@/modules/characters/components/Commit';
import { cx } from '@/shared/utilities/cx';
import { useCampaign, type CampaignCtx } from './useCampaign';
import { ThreadList } from './components/ThreadsTab';
import s from './campaigns.module.css';

export function SessionPage() {
  const { id, sessionId } = useParams();
  const { data, update } = useCampaign(id);
  const session = useLiveQuery(async () => (sessionId ? ((await getSession(sessionId)) ?? null) : null), [sessionId]);
  const navigate = useNavigate();
  const confirm = useConfirm();

  if (data === undefined || session === undefined) return null;
  if (!data || !session || session.campaignId !== data.campaign.id)
    return (
      <EmptyState icon="scroll" title="Sessão não encontrada" actions={<Link to={id ? `/campanhas/${id}?aba=sessoes` : '/campanhas'}>Voltar</Link>}>
        <p>Ela pode ter sido excluída.</p>
      </EmptyState>
    );

  const c = data.campaign;
  const ctx: CampaignCtx = { ...data, update };
  const idx = data.sessions.findIndex((x) => x.id === session.id);
  const prev = data.sessions[idx - 1];
  const next = data.sessions[idx + 1];
  const save = async (p: Partial<SessionRecord>, summary: string) => {
    const cur = await getSession(session.id);
    if (cur) await saveSession({ ...cur, ...p }, `Sessão #${cur.number}: ${summary}`);
  };
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const linkedThreads = c.threads.filter((t) => !t.sessionIds.includes(session.id) && t.status === 'aberta');
  const prep = data.preps.find((p) => p.id === session.preparationId);

  return (
    <>
      <header className={s.header}>
        <div>
          <p className={s.eyebrow}>
            <Link to="/campanhas">Campanhas</Link> · <Link to={`/campanhas/${c.id}?aba=sessoes`}>{c.name}</Link>
          </p>
          <h1 className={s.title}>
            <span className={s.sessionNum}>#{session.number}</span> {session.title}
          </h1>
          <div className={s.badges} style={{ marginTop: 'var(--space-2)' }}>
            <Badge tone={session.status === 'realizada' ? 'valid' : 'warning'}>{SESSION_STATUS_LABEL[session.status]}</Badge>
            <span className={uiStyles.muted}>{session.date}</span>
          </div>
        </div>
        <div className={s.actions}>
          {prev && (
            <Button icon="chevronLeft" onClick={() => navigate(`/campanhas/${c.id}/sessoes/${prev.id}`)}>
              #{prev.number}
            </Button>
          )}
          {next && (
            <Button icon="chevronRight" onClick={() => navigate(`/campanhas/${c.id}/sessoes/${next.id}`)}>
              #{next.number}
            </Button>
          )}
          <Button
            variant="danger"
            icon="trash"
            iconOnly
            onClick={async () => {
              if (!(await confirm({ title: 'Excluir sessão', message: <p>A sessão será removida (pode ser desfeita pelo histórico da campanha).</p>, confirmLabel: 'Excluir', danger: true }))) return;
              await deleteSession(session);
              notify.success('Sessão excluída.');
              navigate(`/campanhas/${c.id}?aba=sessoes`);
            }}
          >
            Excluir sessão
          </Button>
        </div>
      </header>

      <div className={s.twoCol}>
        <div className={uiStyles.stack}>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Registro estruturado</h2>
            <div className={s.formGrid}>
              <Field label="Título" htmlFor="ss-title">
                <CommitInput id="ss-title" value={session.title} maxLength={200} onCommit={(v) => v.trim() && save({ title: v.trim() }, 'título alterado')} />
              </Field>
              <Field label="Número" htmlFor="ss-num">
                <CommitInput id="ss-num" numeric min={0} value={session.number} onCommit={(v) => Number.isFinite(Number(v)) && save({ number: Math.max(0, Math.round(Number(v))) }, 'número alterado')} />
              </Field>
              <Field label="Data" htmlFor="ss-date">
                <CommitInput id="ss-date" type="date" value={session.date} onCommit={(v) => v && save({ date: v }, 'data alterada')} />
              </Field>
              <Field label="Situação" htmlFor="ss-status">
                <Select id="ss-status" value={session.status} onChange={(e) => save({ status: e.target.value as SessionStatus }, SESSION_STATUS_LABEL[e.target.value as SessionStatus])}>
                  {Object.entries(SESSION_STATUS_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Resumo" htmlFor="ss-summary">
              <CommitTextArea id="ss-summary" rows={3} value={session.summary} onCommit={(v) => save({ summary: v }, 'resumo editado')} placeholder="O que aconteceu, em poucas linhas." />
            </Field>
            <Field label="Recompensas e experiência" htmlFor="ss-rewards">
              <CommitTextArea id="ss-rewards" rows={2} value={session.rewards} onCommit={(v) => save({ rewards: v }, 'recompensas editadas')} />
            </Field>
          </section>
          <section className={s.panel}>
            <MarkdownField label="Diário da sessão (Markdown)" rows={16} value={session.journal} onCommit={(v) => save({ journal: v }, 'diário editado')} startInPreview placeholder="Relato livre da sessão…" />
          </section>
          <section className={s.panel}>
            <MarkdownField label="Notas do mestre" rows={6} value={session.notes} onCommit={(v) => save({ notes: v }, 'notas editadas')} startInPreview />
          </section>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Pistas, mistérios, missões, decisões e consequências</h2>
            <ThreadList {...ctx} sessionId={session.id} />
            {linkedThreads.length > 0 && (
              <div>
                <span className={uiStyles.muted}>Registros em aberto da campanha que também apareceram nesta sessão:</span>
                <div className={s.chips}>
                  {linkedThreads.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={s.chip}
                      onClick={() => update({ threads: c.threads.map((x) => (x.id === t.id ? { ...x, sessionIds: [...x.sessionIds, session.id] } : x)) }, `${t.title}: apareceu na sessão #${session.number}`)}
                    >
                      + {THREAD_KIND_LABEL[t.kind]}: {t.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className={uiStyles.stack}>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Presença</h2>
            <div className={s.chips}>
              {c.participants.map((p) => (
                <button key={p.id} type="button" className={cx(s.chip, session.participantIds.includes(p.id) && s.chipOn)} aria-pressed={session.participantIds.includes(p.id)} onClick={() => save({ participantIds: toggle(session.participantIds, p.id) }, `presença de ${p.name}`)}>
                  {p.name}
                </button>
              ))}
              {!c.participants.length && <span className={uiStyles.muted}>Sem participantes cadastrados.</span>}
            </div>
          </section>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Personagens</h2>
            <div className={s.chips}>
              {c.trajectories.map((t) => (
                <button key={t.characterId} type="button" className={cx(s.chip, session.characterIds.includes(t.characterId) && s.chipOn)} aria-pressed={session.characterIds.includes(t.characterId)} onClick={() => save({ characterIds: toggle(session.characterIds, t.characterId) }, `presença de ${t.name}`)}>
                  {t.name}
                </button>
              ))}
              {!c.trajectories.length && <span className={uiStyles.muted}>Sem personagens na campanha.</span>}
            </div>
          </section>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>NPCs envolvidos</h2>
            <div className={s.chips}>
              {data.npcs.map((n) => (
                <button key={n.id} type="button" className={cx(s.chip, session.npcIds.includes(n.id) && s.chipOn)} aria-pressed={session.npcIds.includes(n.id)} onClick={() => save({ npcIds: toggle(session.npcIds, n.id) }, `NPC ${n.name}`)}>
                  {n.name}
                </button>
              ))}
              {!data.npcs.length && <span className={uiStyles.muted}>Cadastre NPCs na aba NPCs da campanha.</span>}
            </div>
            {session.npcIds.length > 0 && (
              <ul className={s.list}>
                {session.npcIds
                  .map((nid) => data.npcs.find((n) => n.id === nid))
                  .filter(Boolean)
                  .map((n) => (
                    <li key={n!.id}>
                      <Link to={`/npcs/${n!.id}`}>{n!.name}</Link> <span className={uiStyles.muted}>{n!.role || n!.concept}</span>
                    </li>
                  ))}
              </ul>
            )}
          </section>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Preparação</h2>
            <Select aria-label="Preparação usada" value={session.preparationId ?? ''} onChange={(e) => save({ preparationId: e.target.value || undefined }, 'preparação vinculada')}>
              <option value="">Nenhuma</option>
              {data.preps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
            <div className={s.actions}>
              {prep && <Link to={`/mestre/preparacoes/${prep.id}`}>Abrir “{prep.title}”</Link>}
              {!prep && (
                <Button
                  size="sm"
                  icon="plus"
                  onClick={async () => {
                    const rec = await savePrep(newPrep({ title: `Preparação — #${session.number} ${session.title}`, campaignId: c.id, sessionId: session.id }), 'Preparação criada', 'criar');
                    await save({ preparationId: rec.id }, 'preparação criada');
                    navigate(`/mestre/preparacoes/${rec.id}`);
                  }}
                >
                  Preparar esta sessão
                </Button>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
