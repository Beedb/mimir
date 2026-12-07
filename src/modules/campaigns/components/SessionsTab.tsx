import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { deleteSession, newSession, saveSession } from '@/core/campaigns/repository';
import { SESSION_STATUS_LABEL, type SessionStatus } from '@/core/campaigns/types';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, SearchInput, Select, uiStyles } from '@/shared/components/uiAll';
import { normalizeSearch } from '@/shared/utilities/ids';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export function SessionsTab({ campaign: c, sessions }: CampaignCtx) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'' | SessionStatus>('');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const q = normalizeSearch(query);
  const list = sessions
    .filter((x) => (!status || x.status === status) && (!q || normalizeSearch(`${x.title} ${x.summary} ${x.journal} ${x.notes}`).includes(q)))
    .sort((a, b) => (order === 'asc' ? 1 : -1) * (a.number - b.number));

  const create = async () => {
    const rec = await saveSession(await newSession(c), 'Sessão criada', 'criar');
    navigate(`/campanhas/${c.id}/sessoes/${rec.id}`);
  };

  return (
    <div className={uiStyles.stack}>
      <div className={s.toolbar}>
        <div className={s.actions}>
          <Button variant="primary" icon="plus" onClick={create}>
            Nova sessão
          </Button>
          <Select aria-label="Filtrar sessões por situação" value={status} onChange={(e) => setStatus(e.target.value as '' | SessionStatus)} style={{ width: 'auto' }}>
            <option value="">Todas</option>
            {Object.entries(SESSION_STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select aria-label="Ordem" value={order} onChange={(e) => setOrder(e.target.value as 'asc' | 'desc')} style={{ width: 'auto' }}>
            <option value="desc">Mais recentes primeiro</option>
            <option value="asc">Mais antigas primeiro</option>
          </Select>
        </div>
        <SearchInput label="Buscar nos diários e resumos" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {!sessions.length && <p className={uiStyles.muted}>Nenhuma sessão ainda. Cada sessão tem diário livre, registro estruturado, presença, NPCs envolvidos e os registros (pistas, decisões, consequências, missões) que surgiram nela.</p>}
      <ul className={s.list}>
        {list.map((x) => {
          const threads = c.threads.filter((t) => t.sessionIds.includes(x.id)).length;
          return (
            <li key={x.id} className={s.item}>
              <div className={s.itemHead}>
                <Link to={`/campanhas/${c.id}/sessoes/${x.id}`} className={s.rowLink}>
                  <span className={s.sessionNum}>#{x.number}</span>
                  <span className={s.itemTitle}>{x.title}</span>
                </Link>
                <span className={s.badges}>
                  <span className={uiStyles.muted}>{x.date}</span>
                  <Badge tone={x.status === 'realizada' ? 'valid' : x.status === 'cancelada' ? 'default' : 'warning'}>{SESSION_STATUS_LABEL[x.status]}</Badge>
                  {threads > 0 && <Badge>{threads} registro(s)</Badge>}
                  <Button
                    size="sm"
                    variant="danger"
                    icon="trash"
                    iconOnly
                    onClick={async () => {
                      if (!(await confirm({ title: 'Excluir sessão', message: <p>A sessão #{x.number} “{x.title}” será removida (pode ser desfeita pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
                      await deleteSession(x);
                      notify.success('Sessão excluída.');
                    }}
                  >
                    Excluir sessão {x.number}
                  </Button>
                </span>
              </div>
              {x.summary && <p className={s.itemText}>{x.summary}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
