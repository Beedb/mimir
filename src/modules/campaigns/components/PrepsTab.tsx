import { Link, useNavigate } from 'react-router-dom';
import { newPrep, savePrep } from '@/core/gm/repository';
import { PREP_STATUS_LABEL } from '@/core/gm/types';
import { Badge, Button, uiStyles } from '@/shared/components/uiAll';
import { formatDateTime } from '@/shared/utilities/ids';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export function PrepsTab({ campaign: c, preps, sessions }: CampaignCtx) {
  const navigate = useNavigate();
  const sessionOf = (id?: string) => sessions.find((x) => x.id === id);
  const next = sessions.find((x) => x.status === 'planejada');

  const create = async (sessionId?: string) => {
    const ses = sessionOf(sessionId);
    const rec = await savePrep(newPrep({ title: ses ? `Preparação — #${ses.number} ${ses.title}` : `Preparação — ${c.name}`, campaignId: c.id, sessionId }), 'Preparação criada', 'criar');
    navigate(`/mestre/preparacoes/${rec.id}`);
  };

  return (
    <div className={uiStyles.stack}>
      <p className={uiStyles.muted}>Editor livre e modelos estruturados (agenda, eventos, NPCs, encontros e informações-chave), ligados à campanha e, se quiser, a uma sessão.</p>
      <div className={s.actions}>
        <Button variant="primary" icon="plus" onClick={() => create()}>
          Nova preparação
        </Button>
        {next && (
          <Button icon="plus" onClick={() => create(next.id)}>
            Preparar a sessão #{next.number}
          </Button>
        )}
      </div>
      {!preps.length && <p className={uiStyles.muted}>Nenhuma preparação.</p>}
      <ul className={s.list}>
        {preps.map((p) => {
          const ses = sessionOf(p.sessionId);
          const done = p.agenda.filter((a) => a.done).length;
          return (
            <li key={p.id} className={s.item}>
              <div className={s.itemHead}>
                <Link to={`/mestre/preparacoes/${p.id}`} className={s.itemTitle}>
                  {p.title}
                </Link>
                <span className={s.badges}>
                  <Badge tone={p.status === 'pronta' ? 'valid' : p.status === 'usada' ? 'default' : 'warning'}>{PREP_STATUS_LABEL[p.status]}</Badge>
                  {ses && <Badge tone="accent">Sessão #{ses.number}</Badge>}
                  {p.agenda.length > 0 && (
                    <Badge>
                      Agenda {done}/{p.agenda.length}
                    </Badge>
                  )}
                  {p.encounters.length > 0 && <Badge>{p.encounters.length} encontro(s)</Badge>}
                </span>
              </div>
              <span className={s.date}>Atualizada em {formatDateTime(p.updatedAt)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
