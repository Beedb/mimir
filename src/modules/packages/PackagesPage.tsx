/**
 * O "armário": todos os pacotes instalados, agrupados por sistema.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { getDb } from '@/core/database/db';
import { isPackageEditable, setPackageEnabled } from '@/core/packages/repository';
import { getSystem, listSystems, resolveSystem } from '@/systems/registry';
import { systemTemplatePackage } from '@/systems/templates';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, EmptyState, OriginBadge, PageHeader, uiStyles } from '@/shared/components/ui';
import { formatDateTime } from '@/shared/utilities/ids';
import { downloadJson } from '@/shared/utilities/download';
import { useSettings } from '@/app/providers/SettingsProvider';
import { cx } from '@/shared/utilities/cx';
import { CombineDialog } from './components/CombineDialog';
import { CreatePackageDialog } from './components/CreatePackageDialog';
import { ImportDialog } from './components/ImportDialog';
import s from './packages.module.css';

export function PackagesPage() {
  const packages = useLiveQuery(() => getDb().packages.toArray(), []);
  const { settings } = useSettings();
  const [importOpen, setImportOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [combineOpen, setCombineOpen] = useState(false);

  const systemsWithPackages = [...new Set((packages ?? []).map((p) => p.system))];
  const systems = listSystems().filter((sys) => sys.status === 'ativo' || systemsWithPackages.includes(sys.id));
  for (const id of systemsWithPackages) if (!getSystem(id)) systems.push(resolveSystem(id));

  const downloadTemplate = (systemId: string) => {
    const pkg = systemTemplatePackage(systemId, { id: `${systemId}-modelo`, name: `Modelo ${resolveSystem(systemId).name}`, origin: 'homebrew' });
    downloadJson(pkg, `${systemId}-modelo-de-pacote.json`, settings.files.exportPretty);
  };

  return (
    <>
      <PageHeader
        eyebrow="Armário"
        title="Pacotes"
        subtitle="Cada pacote é uma coleção estruturada de conteúdo de um sistema. Importe, crie, atualize e organize — suas personalizações nunca são perdidas em atualizações."
        actions={
          <>
            <Button icon="merge" onClick={() => setCombineOpen(true)} disabled={(packages?.length ?? 0) < 2}>
              Combinar
            </Button>
            <Button icon="plus" onClick={() => setCreateOpen(true)}>
              Criar pacote
            </Button>
            <Button variant="primary" icon="upload" onClick={() => setImportOpen(true)}>
              Importar
            </Button>
          </>
        }
      />

      {packages && packages.length === 0 && (
        <EmptyState
          icon="cabinet"
          title="O armário está vazio"
          actions={
            <>
              <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
                Criar pacote a partir do modelo T20
              </Button>
              <Button icon="upload" onClick={() => setImportOpen(true)}>
                Importar pacote
              </Button>
            </>
          }
        >
          <p>
            Nenhum pacote instalado ainda. O Mímir não inclui conteúdo de regras: os pacotes são criados ou importados por você, aos poucos.
            Comece criando um pacote a partir do modelo de estrutura — ele traz as categorias do sistema, prontas para receber os assuntos.
          </p>
        </EmptyState>
      )}

      {systems.map((sys) => {
        const list = (packages ?? []).filter((p) => p.system === sys.id).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (!list.length && sys.status !== 'ativo') return null;
        if (!list.length && packages?.length === 0) return null;
        return (
          <section key={sys.id} className={s.systemBlock} aria-labelledby={`sys-${sys.id}`}>
            <div className={s.systemHead}>
              <h2 id={`sys-${sys.id}`}>{sys.name}</h2>
              {sys.status === 'planejado' && <Badge tone="warning">Adaptador pendente</Badge>}
              <span style={{ flex: 1 }} />
              {sys.status === 'ativo' && (
                <Button size="sm" variant="ghost" icon="download" onClick={() => downloadTemplate(sys.id)} title="Baixar um pacote vazio com a estrutura de categorias do sistema">
                  Modelo de pacote (.json)
                </Button>
              )}
            </div>
            {list.length === 0 ? (
              <p className={uiStyles.muted}>Nenhum pacote deste sistema.</p>
            ) : (
              <div className={uiStyles.grid}>
                {list.map((p) => (
                  <Card key={p.id} className={cx(s.pkgCard, !p.enabled && s.pkgDisabled)} ornate={p.origin === 'official'}>
                    <div className={uiStyles.row}>
                      <OriginBadge origin={p.origin} />
                      {p.extends && <Badge icon="layers">Extensão</Badge>}
                      {!p.enabled && <Badge>Desativado</Badge>}
                      {p.authoring && p.origin === 'official' && <Badge tone="accent" icon="edit">Em autoria</Badge>}
                      {!isPackageEditable(p) && <Badge icon="lock">Somente leitura</Badge>}
                    </div>
                    <h3 className={s.pkgName}>
                      <Link to={`/pacotes/${encodeURIComponent(p.id)}`} className={s.pkgLink}>
                        {p.name}
                      </Link>
                    </h3>
                    <div className={s.pkgMeta}>
                      <span className={s.version}>v{p.version}</span>
                      <span>{p.entryCount} assuntos</span>
                      <span>{p.manifest.categories.length} categorias</span>
                    </div>
                    <div className={s.pkgMeta}>Atualizado em {formatDateTime(p.updatedAt)}</div>
                    <label className={uiStyles.checkbox} style={{ margin: 0, position: 'relative', zIndex: 1 }}>
                      <input type="checkbox" checked={p.enabled} onChange={(e) => void setPackageEnabled(p.id, e.target.checked)} />
                      <span className={uiStyles.muted}>Ativo na biblioteca</span>
                    </label>
                  </Card>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <CreatePackageDialog open={createOpen} onClose={() => setCreateOpen(false)} />
      <CombineDialog open={combineOpen} onClose={() => setCombineOpen(false)} />
    </>
  );
}
