import { useEffect, useState } from 'react';
import { defaultLayout, normalizeLayout } from '@/core/campaigns/repository';
import { CAMPAIGN_TABS, type CampaignLayout } from '@/core/campaigns/types';
import { Button, Checkbox, Dialog, TextInput, uiStyles } from '@/shared/components/uiAll';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

/** Personaliza a estrutura da campanha: ordem, nomes e abas ocultas. */
export function LayoutDialog({ open, onClose, campaign, update }: CampaignCtx & { open: boolean; onClose: () => void }) {
  const [layout, setLayout] = useState<CampaignLayout>(campaign.layout);
  useEffect(() => {
    if (open) setLayout(campaign.layout);
  }, [open, campaign.layout]);
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= layout.tabs.length) return;
    const tabs = [...layout.tabs];
    [tabs[i], tabs[j]] = [tabs[j]!, tabs[i]!];
    setLayout({ tabs });
  };
  const set = (i: number, p: Partial<CampaignLayout['tabs'][number]>) => setLayout({ tabs: layout.tabs.map((t, k) => (k === i ? { ...t, ...p } : t)) });
  return (
    <Dialog
      title="Organizar abas da campanha"
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={() => setLayout(defaultLayout())}>
            Restaurar padrão
          </Button>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            icon="check"
            onClick={async () => {
              await update({ layout: normalizeLayout(layout) }, 'Estrutura da campanha personalizada');
              onClose();
            }}
          >
            Salvar
          </Button>
        </>
      }
    >
      <p className={uiStyles.muted}>Reordene, renomeie ou oculte abas só desta campanha. Os dados das abas ocultas são mantidos.</p>
      {layout.tabs.map((t, i) => {
        const base = CAMPAIGN_TABS.find((x) => x.id === t.id)!;
        return (
          <div key={t.id} className={s.layoutRow}>
            <Checkbox label="" aria-label={`Mostrar ${base.label}`} checked={!t.hidden} disabled={t.id === 'visao'} onChange={(e) => set(i, { hidden: !e.target.checked })} />
            <TextInput aria-label={`Nome da aba ${base.label}`} value={t.label ?? ''} placeholder={base.label} maxLength={60} onChange={(e) => set(i, { label: e.target.value })} />
            <Button size="sm" variant="ghost" icon="chevronUp" iconOnly onClick={() => move(i, -1)}>
              Mover {base.label} para cima
            </Button>
            <Button size="sm" variant="ghost" icon="chevronDown" iconOnly onClick={() => move(i, 1)}>
              Mover {base.label} para baixo
            </Button>
          </div>
        );
      })}
    </Dialog>
  );
}
