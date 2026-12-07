/**
 * Resultado temporário de um gerador: fica só na tela até ser salvo na
 * biblioteca pessoal (opcionalmente ligado a uma campanha).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { listCampaigns } from '@/core/campaigns/repository';
import { saveGenerated } from '@/core/gm/repository';
import { notify } from '@/core/notifications/notify';
import { Button, Markdown, Select } from '@/shared/components/uiAll';
import s from '../gm.module.css';

export interface TempResult {
  id: string;
  kind: string;
  title: string;
  text: string;
  source: string;
}

export function ResultCard({ result, onDiscard, extra }: { result: TempResult; onDiscard?: () => void; extra?: ReactNode }) {
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const [campaignId, setCampaignId] = useState('');
  const [saved, setSaved] = useState(false);
  return (
    <article className={s.result}>
      <div className={s.resultHead}>
        <h3 className={s.resultTitle}>{result.title}</h3>
        <span className={s.muted}>{result.source}</span>
      </div>
      <Markdown source={result.text} />
      <div className={s.actions}>
        <Select aria-label="Campanha do resultado" value={campaignId} onChange={(e) => setCampaignId(e.target.value)} disabled={saved}>
          <option value="">Sem campanha</option>
          {(campaigns ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          icon={saved ? 'check' : 'bookmark'}
          variant={saved ? 'default' : 'primary'}
          disabled={saved}
          onClick={async () => {
            await saveGenerated({ kind: result.kind, title: result.title, text: result.text, source: result.source, campaignId: campaignId || undefined, tags: [] });
            setSaved(true);
            notify.success('Resultado salvo na biblioteca pessoal.');
          }}
        >
          {saved ? 'Salvo' : 'Salvar'}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon="copy"
          onClick={() =>
            navigator.clipboard
              .writeText(`${result.title}\n\n${result.text}`)
              .then(() => notify.info('Copiado.'))
              .catch(() => notify.warning('Não foi possível copiar.'))
          }
        >
          Copiar
        </Button>
        {extra}
        {onDiscard && (
          <Button size="sm" variant="ghost" icon="x" onClick={onDiscard}>
            Descartar
          </Button>
        )}
      </div>
    </article>
  );
}
