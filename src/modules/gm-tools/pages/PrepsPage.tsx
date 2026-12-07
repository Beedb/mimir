/** Todas as preparações (de campanhas e avulsas). */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { listCampaigns } from '@/core/campaigns/repository';
import { listPreps, newPrep, savePrep } from '@/core/gm/repository';
import { PREP_STATUS_LABEL } from '@/core/gm/types';
import { Badge, Button, SearchInput, Select } from '@/shared/components/uiAll';
import { formatDateTime, normalizeSearch } from '@/shared/utilities/ids';
import s from '../gm.module.css';

export function PrepsPage() {
  const preps = useLiveQuery(() => listPreps(), []);
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [campaign, setCampaign] = useState('');
  if (!preps) return null;
  const q = normalizeSearch(query);
  const list = preps.filter((p) => (!campaign || (campaign === '-' ? !p.campaignId : p.campaignId === campaign)) && (!q || normalizeSearch(`${p.title} ${p.content}`).includes(q)));

  return (
    <div className={s.panel}>
      <div className={s.actions}>
        <Button
          variant="primary"
          icon="plus"
          onClick={async () => {
            const rec = await savePrep(newPrep({ campaignId: campaign && campaign !== '-' ? campaign : undefined }), 'Preparação criada', 'criar');
            navigate(`/mestre/preparacoes/${rec.id}`);
          }}
        >
          Nova preparação
        </Button>
        <SearchInput label="Buscar preparações" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Filtrar por campanha" value={campaign} onChange={(e) => setCampaign(e.target.value)}>
          <option value="">Todas</option>
          <option value="-">Avulsas (sem campanha)</option>
          {(campaigns ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      {!list.length && <p className={s.muted}>Nenhuma preparação{query || campaign ? ' com esses filtros' : ''}.</p>}
      <ul className={s.list} style={{ maxHeight: 'none' }}>
        {list.map((p) => {
          const camp = campaigns?.find((c) => c.id === p.campaignId);
          return (
            <li key={p.id}>
              <Link to={`/mestre/preparacoes/${p.id}`} className={s.listItem}>
                <span className={s.actions}>
                  <strong>{p.title}</strong>
                  <Badge tone={p.status === 'pronta' ? 'valid' : p.status === 'usada' ? 'default' : 'warning'}>{PREP_STATUS_LABEL[p.status]}</Badge>
                  {camp && <Badge tone="accent">{camp.name}</Badge>}
                </span>
                <span className={s.muted}>
                  Atualizada em {formatDateTime(p.updatedAt)}
                  {p.agenda.length ? ` · agenda ${p.agenda.filter((a) => a.done).length}/${p.agenda.length}` : ''}
                  {p.encounters.length ? ` · ${p.encounters.length} encontro(s)` : ''}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
