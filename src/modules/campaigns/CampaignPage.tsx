/**
 * Página da campanha, organizada em abas configuráveis por campanha.
 */
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { deleteCampaign } from '@/core/campaigns/repository';
import { CAMPAIGN_STATUS_LABEL, CAMPAIGN_TABS, type CampaignTabId } from '@/core/campaigns/types';
import { notify } from '@/core/notifications/notify';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, EmptyState, MarkdownField, Tabs } from '@/shared/components/uiAll';
import { NpcList } from '@/modules/npcs/components/NpcList';
import { downloadCampaign } from './CampaignsPage';
import { useCampaign, type CampaignCtx } from './useCampaign';
import { OverviewTab } from './components/OverviewTab';
import { ParticipantsTab } from './components/ParticipantsTab';
import { CharactersTab } from './components/CharactersTab';
import { SessionsTab } from './components/SessionsTab';
import { PrepsTab } from './components/PrepsTab';
import { ThreadsTab } from './components/ThreadsTab';
import { InfoTab } from './components/InfoTab';
import { HistoryTab } from './components/HistoryTab';
import { LayoutDialog } from './components/LayoutDialog';
import s from './campaigns.module.css';

export function CampaignPage() {
  const { id } = useParams();
  const { data, update } = useCampaign(id);
  const [params, setParams] = useSearchParams();
  const [layoutOpen, setLayoutOpen] = useState(false);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { settings } = useSettings();

  if (data === undefined) return null;
  if (data === null)
    return (
      <EmptyState icon="scroll" title="Campanha não encontrada" actions={<Link to="/campanhas">Voltar às campanhas</Link>}>
        <p>Ela pode ter sido excluída ou o endereço está incorreto.</p>
      </EmptyState>
    );

  const c = data.campaign;
  const visible = c.layout.tabs.filter((t) => !t.hidden);
  const requested = params.get('aba') as CampaignTabId | null;
  const tab: CampaignTabId = requested && visible.some((t) => t.id === requested) ? requested : (visible[0]?.id ?? 'visao');
  const setTab = (t: CampaignTabId) => setParams((p) => {
    const n = new URLSearchParams(p);
    n.set('aba', t);
    return n;
  }, { replace: true });
  const label = (tid: CampaignTabId) => c.layout.tabs.find((t) => t.id === tid)?.label || CAMPAIGN_TABS.find((t) => t.id === tid)!.label;
  const ctx: CampaignCtx = { ...data, update };

  const remove = async () => {
    const ok = await confirm({
      title: 'Excluir campanha',
      message: <p>Sessões e preparações desta campanha serão removidas; personagens e NPCs continuam nas bibliotecas, sem vínculo.</p>,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteCampaign(c);
    notify.success('Campanha excluída.');
    navigate('/campanhas');
  };

  return (
    <>
      <header className={s.header}>
        <div>
          <p className={s.eyebrow}>
            <Link to="/campanhas">Campanhas</Link> · {resolveSystem(c.system).name}
          </p>
          <h1 className={s.title}>{c.name}</h1>
          {c.tagline && <p className={s.tagline}>{c.tagline}</p>}
          <div className={s.badges} style={{ marginTop: 'var(--space-2)' }}>
            <Badge tone={c.status === 'ativa' ? 'valid' : 'default'}>{CAMPAIGN_STATUS_LABEL[c.status]}</Badge>
            <Badge tone="accent">{data.sessions.length} sessão(ões)</Badge>
          </div>
        </div>
        <div className={s.actions}>
          <ButtonLink icon="swords" to={`/combate?campanha=${c.id}`}>
            Combates
          </ButtonLink>
          <ButtonLink icon="map" to={`/mapas?campanha=${c.id}`}>
            Mapas
          </ButtonLink>
          <Button icon="layers" onClick={() => setLayoutOpen(true)}>
            Organizar abas
          </Button>
          <Button icon="download" onClick={() => downloadCampaign(c, settings.files.exportPretty)}>
            Exportar
          </Button>
          <Button variant="danger" icon="trash" iconOnly onClick={remove}>
            Excluir campanha
          </Button>
        </div>
      </header>

      <div className={s.tabsWrap}>
        <Tabs value={tab} onChange={setTab} items={visible.map((t) => ({ id: t.id, label: label(t.id) }))} />
      </div>

      {tab === 'visao' && <OverviewTab {...ctx} onOpenTab={setTab} />}
      {tab === 'participantes' && <ParticipantsTab {...ctx} />}
      {tab === 'personagens' && <CharactersTab {...ctx} />}
      {tab === 'sessoes' && <SessionsTab {...ctx} />}
      {tab === 'preparacoes' && <PrepsTab {...ctx} />}
      {tab === 'npcs' && <NpcList system={c.system} campaignId={c.id} kind="npc" />}
      {tab === 'inimigos' && <NpcList system={c.system} campaignId={c.id} kind="inimigo" />}
      {tab === 'registros' && <ThreadsTab {...ctx} />}
      {tab === 'informacoes' && <InfoTab {...ctx} />}
      {tab === 'notas' && (
        <div className={s.panel}>
          <MarkdownField label="Notas da campanha (Markdown)" rows={18} value={c.notes} onCommit={(v) => update({ notes: v }, 'Notas da campanha editadas')} startInPreview />
        </div>
      )}
      {tab === 'historico' && <HistoryTab {...ctx} />}

      <LayoutDialog open={layoutOpen} onClose={() => setLayoutOpen(false)} {...ctx} />
    </>
  );
}
