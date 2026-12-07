import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { dependentsOf, getPackage, isPackageEditable, removePackage, setAuthoring, setPackageEnabled } from '@/core/packages/repository';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, EmptyState, OriginBadge, PageHeader, Tabs } from '@/shared/components/ui';
import { downloadJson } from '@/shared/utilities/download';
import { CategoriesTab } from './components/CategoriesTab';
import { CreatePackageDialog, type CreateMode } from './components/CreatePackageDialog';
import { EntriesTab } from './components/EntriesTab';
import { OverviewTab } from './components/OverviewTab';
import { RulesTab } from './components/RulesTab';
import { SourcesTab } from './components/SourcesTab';
import { VersionsTab } from './components/VersionsTab';
import s from './packages.module.css';

type Tab = 'overview' | 'categories' | 'entries' | 'sources' | 'rules' | 'versions';

export function PackageDetailPage() {
  const { packageId = '' } = useParams();
  const id = decodeURIComponent(packageId);
  const rec = useLiveQuery(() => getDb().packages.get(id), [id]);
  const [tab, setTab] = useState<Tab>('overview');
  const [createMode, setCreateMode] = useState<CreateMode | null>(null);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { settings } = useSettings();

  if (rec === undefined) return null;
  if (rec === null || !rec) {
    return (
      <EmptyState icon="cabinet" title="Pacote não encontrado" actions={<ButtonLink to="/pacotes">Voltar aos pacotes</ButtonLink>}>
        <p>O pacote "{id}" não está instalado.</p>
      </EmptyState>
    );
  }
  const editable = isPackageEditable(rec);
  const system = resolveSystem(rec.system);

  const exportPkg = async () => {
    const pkg = await getPackage(rec.id);
    if (pkg) downloadJson(pkg, `${pkg.id}-v${pkg.version}.json`, settings.files.exportPretty);
  };

  const remove = async () => {
    const deps = await dependentsOf(rec.id);
    if (deps.length) {
      notify.warning('Não é possível excluir', `Estes pacotes dependem dele: ${deps.map((d) => d.name).join(', ')}.`);
      return;
    }
    const ok = await confirm({
      title: 'Excluir pacote',
      message: (
        <>
          <p>
            O pacote <strong>{rec.name}</strong> e seus {rec.entryCount} assuntos serão removidos deste dispositivo, junto com o histórico de versões.
          </p>
          <p>Esta ação não pode ser desfeita. Considere exportar o pacote antes.</p>
        </>
      ),
      confirmLabel: 'Excluir definitivamente',
      danger: true,
      typeToConfirm: rec.id,
    });
    if (!ok) return;
    try {
      await removePackage(rec.id);
      notify.success(`Pacote excluído: ${rec.name}`);
      navigate('/pacotes');
    } catch (e) {
      notify.error('Falha ao excluir', (e as Error).message);
    }
  };

  const toggleAuthoring = async () => {
    if (rec.authoring) {
      const ok = await confirm({
        title: 'Encerrar autoria',
        message: 'O pacote oficial ficará somente leitura. Você poderá reabrir a autoria depois, pois ele foi criado aqui.',
        confirmLabel: 'Encerrar autoria',
      });
      if (!ok) return;
    }
    try {
      await setAuthoring(rec.id, !rec.authoring);
    } catch (e) {
      notify.error('Não foi possível alterar', (e as Error).message);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={`Pacote · ${system.name}`}
        title={rec.name}
        subtitle={
          <span className={s.pkgMeta} style={{ fontSize: 'var(--text-sm)' }}>
            <OriginBadge origin={rec.origin} />
            <span className={s.version}>v{rec.version}</span>
            <code>{rec.id}</code>
            {rec.extends && (
              <Badge icon="layers">
                Extensão de <Link to={`/pacotes/${encodeURIComponent(rec.extends)}`}>{rec.extends}</Link>
              </Badge>
            )}
            {!editable && <Badge icon="lock">Somente leitura</Badge>}
            {rec.authoring && rec.origin === 'official' && (
              <Badge tone="accent" icon="edit">
                Em autoria
              </Badge>
            )}
            {!rec.enabled && <Badge>Desativado</Badge>}
          </span>
        }
        actions={
          <>
            <ButtonLink to={`/regras/${rec.system}`} icon="grimoire" size="sm">
              Ver na biblioteca
            </ButtonLink>
            <Button size="sm" icon="download" onClick={() => void exportPkg()}>
              Exportar
            </Button>
            <Button size="sm" icon="copy" onClick={() => setCreateMode('duplicate')}>
              Duplicar
            </Button>
            <Button size="sm" icon="layers" onClick={() => setCreateMode('extension')}>
              Criar extensão
            </Button>
            <Button size="sm" icon={rec.enabled ? 'eyeOff' : 'eye'} onClick={() => void setPackageEnabled(rec.id, !rec.enabled)}>
              {rec.enabled ? 'Desativar' : 'Ativar'}
            </Button>
            {rec.origin === 'official' && rec.installedFrom !== 'import' && (
              <Button size="sm" icon={rec.authoring ? 'lock' : 'edit'} onClick={() => void toggleAuthoring()}>
                {rec.authoring ? 'Encerrar autoria' : 'Reabrir autoria'}
              </Button>
            )}
            <Button size="sm" variant="danger" icon="trash" onClick={() => void remove()}>
              Excluir
            </Button>
          </>
        }
      />

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'overview', label: 'Visão geral' },
          { id: 'categories', label: `Categorias (${rec.manifest.categories.length})` },
          { id: 'entries', label: `Assuntos (${rec.entryCount})` },
          { id: 'sources', label: `Fontes (${rec.manifest.sources.length})` },
          { id: 'rules', label: 'Regras gerais' },
          { id: 'versions', label: 'Versões' },
        ]}
      />
      {tab === 'overview' && <OverviewTab rec={rec} editable={editable} />}
      {tab === 'categories' && <CategoriesTab rec={rec} editable={editable} />}
      {tab === 'entries' && <EntriesTab rec={rec} editable={editable} />}
      {tab === 'sources' && <SourcesTab rec={rec} editable={editable} />}
      {tab === 'rules' && <RulesTab rec={rec} editable={editable} />}
      {tab === 'versions' && <VersionsTab rec={rec} editable={editable} />}

      <CreatePackageDialog open={!!createMode} onClose={() => setCreateMode(null)} initialMode={createMode ?? 'duplicate'} basePackageId={rec.id} />
    </>
  );
}
