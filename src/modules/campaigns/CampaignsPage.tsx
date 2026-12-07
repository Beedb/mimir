/**
 * Lista de campanhas: criar, importar, exportar e excluir.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { deleteCampaign, exportCampaign, importCampaign, listCampaigns, newCampaign, saveCampaign } from '@/core/campaigns/repository';
import { CAMPAIGN_STATUS_LABEL, type CampaignRecord, type CampaignStatus } from '@/core/campaigns/types';
import { getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { listSystems, resolveSystem } from '@/systems/registry';
import { Badge, Button, Card, Dialog, EmptyState, Field, FileDrop, PageHeader, SearchInput, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { downloadJson } from '@/shared/utilities/download';
import { formatDateTime, normalizeSearch } from '@/shared/utilities/ids';
import s from './campaigns.module.css';

export function fileSlug(name: string, fallback: string): string {
  return normalizeSearch(name || fallback).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback;
}

export async function downloadCampaign(c: Pick<CampaignRecord, 'id' | 'name'>, pretty: boolean) {
  downloadJson(await exportCampaign(c.id), `${fileSlug(c.name, 'campanha')}.mimir-campanha.json`, pretty);
}

export function CampaignsPage() {
  const data = useLiveQuery(async () => {
    const db = getDb();
    const campaigns = await listCampaigns();
    const sessions = await db.sessions.toArray();
    const count = new Map<string, number>();
    for (const x of sessions) count.set(String(x.campaignId), (count.get(String(x.campaignId)) ?? 0) + 1);
    return { campaigns, count };
  }, []);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'' | CampaignStatus>('');
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { settings } = useSettings();

  const q = normalizeSearch(query);
  const list = (data?.campaigns ?? []).filter((c) => (!status || c.status === status) && (!q || normalizeSearch(`${c.name} ${c.tagline} ${c.setting ?? ''}`).includes(q)));

  const remove = async (c: CampaignRecord) => {
    const ok = await confirm({
      title: 'Excluir campanha',
      message: (
        <p>
          <strong>{c.name}</strong>, suas sessões e preparações serão removidas. Personagens e NPCs não são apagados: voltam para as bibliotecas sem vínculo. Cada exclusão fica no histórico e pode ser desfeita.
        </p>
      ),
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteCampaign(c);
    notify.success(`Campanha "${c.name}" excluída.`);
  };

  const onImport = async (files: File[]) => {
    for (const f of files) {
      try {
        const rec = await importCampaign(JSON.parse(await f.text()));
        notify.success(`Campanha "${rec.name}" importada.`);
        setImportOpen(false);
        if (files.length === 1) navigate(`/campanhas/${rec.id}`);
      } catch (e) {
        notify.error(`Não foi possível importar ${f.name}`, (e as Error).message);
      }
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Mesa"
        title="Campanhas"
        subtitle="Visão geral, participantes, personagens, sessões, preparações, NPCs, pistas e missões — tudo guardado neste aparelho."
        actions={
          <>
            <Button icon="upload" onClick={() => setImportOpen(true)}>
              Importar
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
              Nova campanha
            </Button>
          </>
        }
      />
      <div className={s.toolbar}>
        <Select aria-label="Filtrar por situação" value={status} onChange={(e) => setStatus(e.target.value as '' | CampaignStatus)} style={{ width: 'auto' }}>
          <option value="">Todas as situações</option>
          {Object.entries(CAMPAIGN_STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <SearchInput label="Buscar campanhas" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {data && !list.length && (
        <EmptyState
          icon="scroll"
          title={query || status ? 'Nada encontrado' : 'Nenhuma campanha ainda'}
          actions={
            !query && !status ? (
              <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
                Criar campanha
              </Button>
            ) : undefined
          }
        >
          {!query && !status && <p>Crie uma campanha para registrar sessões, vincular personagens e acompanhar pistas, missões e decisões.</p>}
        </EmptyState>
      )}

      <div className={uiStyles.grid}>
        {list.map((c) => (
          <Card key={c.id} className={s.card}>
            <Link to={`/campanhas/${c.id}`} className={s.cardLink}>
              <h2 className={s.cardTitle}>{c.name}</h2>
              {c.tagline && <p className={s.cardMeta}>{c.tagline}</p>}
            </Link>
            <div className={s.badges}>
              <Badge>{resolveSystem(c.system).shortName}</Badge>
              <Badge tone={c.status === 'ativa' ? 'valid' : c.status === 'encerrada' ? 'default' : 'warning'}>{CAMPAIGN_STATUS_LABEL[c.status]}</Badge>
              <Badge tone="accent">{data?.count.get(c.id) ?? 0} sessão(ões)</Badge>
              <Badge>{c.trajectories.filter((t) => t.status === 'ativo').length} personagem(ns)</Badge>
            </div>
            <p className={s.date}>Atualizada em {formatDateTime(c.updatedAt)}</p>
            <div className={s.actions}>
              <Button size="sm" icon="download" iconOnly onClick={() => downloadCampaign(c, settings.files.exportPretty)}>
                Exportar campanha
              </Button>
              <Button size="sm" variant="danger" icon="trash" iconOnly onClick={() => remove(c)}>
                Excluir campanha
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <CreateCampaignDialog open={createOpen} onClose={() => setCreateOpen(false)} onCreated={(id) => navigate(`/campanhas/${id}`)} />
      <Dialog title="Importar campanha" open={importOpen} onClose={() => setImportOpen(false)}>
        <p className={uiStyles.muted}>
          Arquivos exportados pelo Mímir (.mimir-campanha.json). A campanha entra como nova: sessões, preparações, NPCs e personagens recebem novos identificadores e nada existente é sobrescrito.
        </p>
        <FileDrop accept=".json,application/json" onFiles={onImport}>
          Solte aqui ou clique para escolher o arquivo da campanha
        </FileDrop>
      </Dialog>
    </>
  );
}

function CreateCampaignDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const systems = listSystems();
  const [name, setName] = useState('');
  const [system, setSystem] = useState(systems.find((x) => x.status === 'ativo')?.id ?? systems[0]?.id ?? '');
  const [tagline, setTagline] = useState('');
  const [master, setMaster] = useState('');
  const create = async () => {
    if (!name.trim()) return;
    const rec = await saveCampaign(
      newCampaign(system, {
        name: name.trim(),
        tagline: tagline.trim(),
        startedAt: new Date().toISOString().slice(0, 10),
        participants: master.trim() ? [{ id: crypto.randomUUID(), name: master.trim(), role: 'mestre', active: true }] : [],
      }),
      `Campanha "${name.trim()}" criada`,
      'criar',
    );
    setName('');
    setTagline('');
    onClose();
    onCreated(rec.id);
  };
  return (
    <Dialog
      title="Nova campanha"
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="check" disabled={!name.trim()} onClick={create}>
            Criar campanha
          </Button>
        </>
      }
    >
      <form
        className={uiStyles.stack}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <Field label="Nome da campanha" htmlFor="nc-name">
          <TextInput id="nc-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
        </Field>
        <Field label="Sistema" htmlFor="nc-system" help="Define quais pacotes, fichas e tabelas a campanha usa.">
          <Select id="nc-system" value={system} onChange={(e) => setSystem(e.target.value)}>
            {systems.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.status === 'planejado' ? ' (sem adaptador)' : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Frase de apresentação" htmlFor="nc-tag">
          <TextInput id="nc-tag" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={300} />
        </Field>
        <Field label="Mestre (opcional)" htmlFor="nc-master">
          <TextInput id="nc-master" value={master} onChange={(e) => setMaster(e.target.value)} maxLength={200} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
