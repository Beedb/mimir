import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { campaignHistory } from '@/core/campaigns/repository';
import { undo, UndoBlockedError } from '@/core/history/history';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { formatDateTime } from '@/shared/utilities/ids';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

const TYPE_LABEL: Record<string, string> = { campaigns: 'campanha', sessions: 'sessão', preparations: 'preparação', npcs: 'NPC', characters: 'personagem' };

export function HistoryTab({ campaign: c }: CampaignCtx) {
  const items = useLiveQuery(() => campaignHistory(c.id), [c.id, c.rev]);
  const [onlyCampaign, setOnlyCampaign] = useState(false);
  const list = (items ?? []).filter((h) => !onlyCampaign || h.entityType !== 'characters');
  return (
    <div className={uiStyles.stack}>
      <div className={uiStyles.row}>
        <Button size="sm" variant={onlyCampaign ? 'primary' : 'default'} aria-pressed={onlyCampaign} onClick={() => setOnlyCampaign(!onlyCampaign)}>
          Ocultar alterações das fichas
        </Button>
        <span className={uiStyles.muted}>Desfazer restaura o estado anterior; se uma alteração posterior depender dela, desfaça a posterior antes.</span>
      </div>
      <ol className={s.history}>
        {list.map((h) => (
          <li key={h.id} className={cx(s.historyItem, h.undone && s.dim)}>
            <span className={s.historyDate}>{formatDateTime(h.at)}</span>
            <span>
              <Badge>{TYPE_LABEL[h.entityType ?? ''] ?? h.entityType}</Badge> {h.summary} {h.undone && <Badge tone="warning">desfeito</Badge>}
            </span>
            {h.undoable && !h.undone ? (
              <Button
                size="sm"
                variant="ghost"
                icon="rotate"
                onClick={async () => {
                  try {
                    await undo(h.id);
                    notify.success('Alteração desfeita.');
                  } catch (e) {
                    notify.warning(e instanceof UndoBlockedError ? e.message : 'Não foi possível desfazer.');
                  }
                }}
              >
                Desfazer
              </Button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ol>
      {items && !list.length && <p className={uiStyles.muted}>Sem registros.</p>}
    </div>
  );
}
