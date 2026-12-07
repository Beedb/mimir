import { Link, useNavigate } from 'react-router-dom';
import { newSession, saveSession } from '@/core/campaigns/repository';
import { CAMPAIGN_STATUS_LABEL, SESSION_STATUS_LABEL, THREAD_KIND_LABEL, type CampaignStatus, type CampaignTabId } from '@/core/campaigns/types';
import { Badge, Button, Field, Markdown, MarkdownField, Select, uiStyles } from '@/shared/components/uiAll';
import { CommitInput } from '@/modules/characters/components/Commit';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export function OverviewTab({ campaign: c, sessions, characters, npcs, update, onOpenTab }: CampaignCtx & { onOpenTab: (t: CampaignTabId) => void }) {
  const navigate = useNavigate();
  const open = c.threads.filter((t) => t.status === 'aberta');
  const last = [...sessions].reverse().slice(0, 4);
  const next = sessions.find((x) => x.status === 'planejada');
  const pinned = c.info.filter((i) => i.pinned);

  const createSession = async () => {
    const rec = await saveSession(await newSession(c), 'Sessão criada', 'criar');
    navigate(`/campanhas/${c.id}/sessoes/${rec.id}`);
  };

  return (
    <div className={s.twoCol}>
      <div className={uiStyles.stack}>
        <section className={s.panel}>
          <h2 className={s.panelTitle}>Dados da campanha</h2>
          <div className={s.formGrid}>
            <Field label="Nome" htmlFor="cv-name">
              <CommitInput id="cv-name" value={c.name} maxLength={200} onCommit={(v) => v.trim() && update({ name: v.trim() }, 'Nome da campanha alterado')} />
            </Field>
            <Field label="Situação" htmlFor="cv-status">
              <Select id="cv-status" value={c.status} onChange={(e) => update({ status: e.target.value as CampaignStatus }, `Situação: ${CAMPAIGN_STATUS_LABEL[e.target.value as CampaignStatus]}`)}>
                {Object.entries(CAMPAIGN_STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Início" htmlFor="cv-start">
              <CommitInput id="cv-start" type="date" value={c.startedAt ?? ''} onCommit={(v) => update({ startedAt: v || undefined }, 'Data de início alterada')} />
            </Field>
            <Field label="Cenário" htmlFor="cv-setting">
              <CommitInput id="cv-setting" value={c.setting ?? ''} maxLength={200} onCommit={(v) => update({ setting: v.trim() || undefined }, 'Cenário alterado')} />
            </Field>
          </div>
          <Field label="Frase de apresentação" htmlFor="cv-tag">
            <CommitInput id="cv-tag" value={c.tagline} maxLength={300} onCommit={(v) => update({ tagline: v.trim() }, 'Apresentação alterada')} />
          </Field>
        </section>
        <section className={s.panel}>
          <MarkdownField label="Visão geral (Markdown)" rows={14} value={c.overview} onCommit={(v) => update({ overview: v }, 'Visão geral editada')} startInPreview placeholder="Premissa, tom, temas, combinados da mesa…" />
        </section>
      </div>

      <div className={uiStyles.stack}>
        <section className={s.panel}>
          <div className={s.stats}>
            <button type="button" className={s.stat} onClick={() => onOpenTab('sessoes')}>
              <span className={s.statLabel}>Sessões</span>
              <span className={s.statValue}>{sessions.filter((x) => x.status === 'realizada').length}</span>
            </button>
            <button type="button" className={s.stat} onClick={() => onOpenTab('personagens')}>
              <span className={s.statLabel}>Personagens</span>
              <span className={s.statValue}>{characters.length}</span>
            </button>
            <button type="button" className={s.stat} onClick={() => onOpenTab('npcs')}>
              <span className={s.statLabel}>NPCs</span>
              <span className={s.statValue}>{npcs.filter((n) => n.kind === 'npc').length}</span>
            </button>
            <button type="button" className={s.stat} onClick={() => onOpenTab('registros')}>
              <span className={s.statLabel}>Em aberto</span>
              <span className={s.statValue}>{open.length}</span>
            </button>
          </div>
          <div className={s.actions}>
            <Button variant="primary" icon="plus" onClick={createSession}>
              Nova sessão
            </Button>
            {next && (
              <Link to={`/campanhas/${c.id}/sessoes/${next.id}`}>
                Próxima: #{next.number} {next.title}
              </Link>
            )}
          </div>
        </section>

        <section className={s.panel}>
          <h2 className={s.panelTitle}>Últimas sessões</h2>
          {last.length ? (
            <ul className={s.timeline}>
              {last.map((x) => (
                <li key={x.id}>
                  <Link to={`/campanhas/${c.id}/sessoes/${x.id}`}>
                    #{x.number} {x.title}
                  </Link>{' '}
                  <span className={uiStyles.muted}>
                    {x.date} · {SESSION_STATUS_LABEL[x.status]}
                  </span>
                  {x.summary && <p className={s.itemText}>{x.summary}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className={uiStyles.muted}>Nenhuma sessão registrada.</p>
          )}
        </section>

        <section className={s.panel}>
          <h2 className={s.panelTitle}>Em aberto</h2>
          {open.length ? (
            <ul className={s.list}>
              {open.slice(0, 8).map((t) => (
                <li key={t.id} className={s.item}>
                  <span className={s.itemHead}>
                    <span className={s.itemTitle}>{t.title}</span>
                    <Badge>{THREAD_KIND_LABEL[t.kind]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={uiStyles.muted}>Nenhuma pista, mistério ou missão em aberto.</p>
          )}
        </section>

        {pinned.length > 0 && (
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Informações fixadas</h2>
            {pinned.map((i) => (
              <div key={i.id}>
                <strong>{i.title}</strong>
                <Markdown source={i.content} />
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
