/** Resultados de geradores salvos na biblioteca pessoal. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { listCampaigns } from '@/core/campaigns/repository';
import { deleteGenerated, listGenerated, saveGenerated } from '@/core/gm/repository';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Markdown, SearchInput, Select } from '@/shared/components/uiAll';
import { formatDateTime, normalizeSearch } from '@/shared/utilities/ids';
import { GENERATORS } from './generators';
import s from '../gm.module.css';

export function SavedPage() {
  const saved = useLiveQuery(() => listGenerated(), []);
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const [query, setQuery] = useState('');
  const [campaign, setCampaign] = useState('');
  if (!saved) return null;
  const q = normalizeSearch(query);
  const list = saved.filter((g) => (!campaign || (campaign === '-' ? !g.campaignId : g.campaignId === campaign)) && (!q || normalizeSearch(`${g.title} ${g.text}`).includes(q)));
  const label = (k: string) => GENERATORS.find((g) => g.id === k)?.label ?? k;

  return (
    <div className={s.panel}>
      <div className={s.actions}>
        <SearchInput label="Buscar nos resultados" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Filtrar por campanha" value={campaign} onChange={(e) => setCampaign(e.target.value)}>
          <option value="">Todas as campanhas</option>
          <option value="-">Sem campanha</option>
          {(campaigns ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      {!saved.length && (
        <p className={s.muted}>
          Nada salvo ainda. Os resultados dos <Link to="/mestre/geradores">geradores</Link> e das <Link to="/mestre/tabelas">tabelas</Link> são temporários até você clicar em “Salvar”.
        </p>
      )}
      {list.map((g) => {
        const camp = campaigns?.find((c) => c.id === g.campaignId);
        return (
          <article key={g.id} className={s.result}>
            <div className={s.resultHead}>
              <h3 className={s.resultTitle}>{g.title}</h3>
              <span className={s.actions}>
                <Badge>{label(g.kind)}</Badge>
                {camp && (
                  <Link to={`/campanhas/${camp.id}`}>
                    <Badge tone="accent">{camp.name}</Badge>
                  </Link>
                )}
                <span className={s.muted}>{formatDateTime(g.createdAt)}</span>
              </span>
            </div>
            <Markdown source={g.text} />
            <div className={s.actions}>
              <span className={s.muted}>{g.source}</span>
              <Select aria-label={`Campanha de ${g.title}`} value={g.campaignId ?? ''} onChange={(e) => saveGenerated({ ...g, campaignId: e.target.value || undefined })}>
                <option value="">Sem campanha</option>
                {(campaigns ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                iconOnly
                onClick={async () => {
                  await deleteGenerated(g);
                  notify.success('Resultado excluído (pode ser desfeito pelo histórico).');
                }}
              >
                Excluir {g.title}
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
