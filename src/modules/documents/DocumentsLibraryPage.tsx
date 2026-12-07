/**
 * Biblioteca Documental: pastas, busca (título/tags e conteúdo), filtros,
 * favoritos, recentes, seleção em lote, importação e exportação.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import type { DocumentFormat, DocumentRecord } from '@/core/database/types';
import { exportLibraryZip } from '@/core/documents/export';
import { FORMATS } from '@/core/documents/formats';
import type { ImportSource } from '@/core/documents/importer';
import { createFolder, deleteDocuments, deleteFolder, indexMissing, moveDocuments, renameFolder, searchDocumentContent } from '@/core/documents/repository';
import { downloadBlob } from '@/core/import-export/backup';
import { notify } from '@/core/notifications/notify';
import { recordSearch } from '@/core/settings/service';
import { toggleFavorite } from '@/core/storage/collections';
import { Button, Checkbox, Dialog, EmptyState, Field, Icon, PageHeader, SearchInput, Select, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { normalizeSearch } from '@/shared/utilities/ids';
import { DocumentCard } from './components/DocumentCard';
import { FolderSelect } from './components/FolderSelect';
import { ImportDialog, sourcesFromDataTransfer } from './components/ImportDialog';
import { NameDialog } from './components/NameDialog';
import { descendantIds, useFolders, useIndexing, type FolderNode } from './useLibraryData';
import lib from '@/modules/rules-library/library.module.css';
import s from './documents.module.css';

type Sort = 'titulo' | 'recentes' | 'adicionados' | 'tamanho';
const SPECIAL = { todos: '', favoritos: 'favoritos', recentes: 'recentes', semPasta: 'sem-pasta' } as const;

export function DocumentsLibraryPage() {
  const [params, setParams] = useSearchParams();
  const place = params.get('pasta') ?? '';
  const q = params.get('q') ?? '';
  const format = (params.get('formato') ?? '') as DocumentFormat | '';
  const sort = (params.get('ordem') ?? 'titulo') as Sort;
  const view = (params.get('vista') ?? 'grade') as 'grade' | 'lista';
  const { settings } = useSettings();
  const confirm = useConfirm();
  const [query, setQuery] = useState(q);
  const [inContent, setInContent] = useState(settings.search.searchInContent);
  const [contentHits, setContentHits] = useState<Set<string> | null>(null);
  const [menuOpen, setMenuOpen] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [dropped, setDropped] = useState<ImportSource[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [folderDialog, setFolderDialog] = useState<null | { mode: 'create' | 'rename'; folder?: FolderNode }>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const indexing = useIndexing();

  const tree = useFolders();
  const docs = useLiveQuery(() => getDb().documents.toArray(), []);
  const favorites = useLiveQuery(async () => new Set((await getDb().favorites.where('kind').equals('document').toArray()).map((f) => f.targetId)), []);
  const recents = useLiveQuery(async () => (await getDb().recents.where('kind').equals('document').reverse().sortBy('at')).map((r) => r.targetId), []);

  useEffect(() => {
    void indexMissing();
  }, []);

  useEffect(() => {
    let alive = true;
    if (!q || !inContent) {
      setContentHits(null);
      return;
    }
    void searchDocumentContent(q).then((hits) => alive && setContentHits(hits));
    return () => {
      alive = false;
    };
  }, [q, inContent, indexing]);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === 'q' });
  };

  const flat = tree?.flat ?? [];
  const currentFolder = flat.find((f) => f.id === place);
  const folderCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of docs ?? []) if (d.folderId) m.set(d.folderId, (m.get(d.folderId) ?? 0) + 1);
    return m;
  }, [docs]);

  const results = useMemo(() => {
    if (!docs) return [];
    let list: DocumentRecord[] = docs;
    if (place === SPECIAL.favoritos) list = list.filter((d) => favorites?.has(d.id));
    else if (place === SPECIAL.recentes) {
      const order = new Map((recents ?? []).map((id, i) => [id, i]));
      list = list.filter((d) => order.has(d.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    } else if (place === SPECIAL.semPasta) list = list.filter((d) => !d.folderId || !flat.some((f) => f.id === d.folderId));
    else if (currentFolder) {
      // Na busca, inclui subpastas; navegando, mostra só a pasta atual.
      const ids = q ? descendantIds(flat, currentFolder.id) : new Set([currentFolder.id]);
      list = list.filter((d) => d.folderId && ids.has(d.folderId));
    }
    if (format) list = list.filter((d) => d.format === format);
    if (q) {
      const n = normalizeSearch(q.trim());
      list = list.filter((d) => d.searchText.includes(n) || contentHits?.has(d.id));
    }
    if (place !== SPECIAL.recentes) {
      const cmp: Record<Sort, (a: DocumentRecord, b: DocumentRecord) => number> = {
        titulo: (a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true }),
        recentes: (a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''),
        adicionados: (a, b) => b.createdAt.localeCompare(a.createdAt),
        tamanho: (a, b) => b.size - a.size,
      };
      list = [...list].sort(cmp[sort]);
    }
    return list;
  }, [docs, place, favorites, recents, flat, currentFolder, format, q, contentHits, sort]);

  const subfolders = currentFolder ? flat.filter((f) => f.parentId === currentFolder.id) : !place && !q ? flat.filter((f) => !f.parentId) : [];
  const showFoldersAtRoot = !place && !q && !format;

  const submitSearch = (value: string) => {
    setParam('q', value.trim());
    if (value.trim()) void recordSearch(value.trim());
  };

  const breadcrumb = useMemo(() => {
    const path: FolderNode[] = [];
    let cur = currentFolder;
    while (cur) {
      path.unshift(cur);
      cur = flat.find((f) => f.id === cur!.parentId);
    }
    return path;
  }, [currentFolder, flat]);

  const toggleSel = (id: string, v: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (v) next.add(id);
      else next.delete(id);
      return next;
    });

  const removeSelected = async () => {
    const ids = [...selected];
    const ok = await confirm({
      title: `Excluir ${ids.length} documento(s)`,
      message: 'Os arquivos, versões e anotações desses documentos serão apagados deste navegador. Faça um backup antes, se necessário.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteDocuments(ids);
    setSelected(new Set());
    notify.success('Documentos excluídos.');
  };

  const exportSelected = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      const blob = await exportLibraryZip(ids);
      downloadBlob(blob, `mimir-documentos-${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (e) {
      notify.error('Falha ao exportar', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeFolder = async (f: FolderNode) => {
    const ok = await confirm({
      title: `Excluir a pasta "${f.name}"`,
      message: 'Os documentos e subpastas não são apagados: passam para a pasta acima.',
      confirmLabel: 'Excluir pasta',
      danger: true,
    });
    if (!ok) return;
    await deleteFolder(f.id);
    setParam('pasta', f.parentId ?? '');
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!e.dataTransfer.types.includes('Files')) return;
    const sources = await sourcesFromDataTransfer(e.dataTransfer);
    if (sources.length) {
      setDropped(sources);
      setImportOpen(true);
    }
  };

  const defaultImportFolder = currentFolder?.id ?? null;
  const menuItem = (key: string, label: string, icon: Parameters<typeof Icon>[0]['name'], count?: number) => (
    <li>
      <button type="button" className={cx(lib.menuItem, place === key && lib.menuItemActive)} onClick={() => setParam('pasta', key)}>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <Icon name={icon} size={15} />
          {label}
        </span>
        {count !== undefined && <span className={lib.count}>{count}</span>}
      </button>
    </li>
  );

  const renderTree = (nodes: FolderNode[]) => (
    <ul className={lib.menuSub} style={{ marginLeft: 0 }}>
      {nodes.map((f) => (
        <li key={f.id}>
          <button type="button" className={cx(lib.menuItem, place === f.id && lib.menuItemActive)} onClick={() => setParam('pasta', f.id)}>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
              <Icon name="folder" size={15} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
            </span>
            <span className={lib.count}>{folderCounts.get(f.id) ?? 0}</span>
          </button>
          {f.children.length > 0 && renderTree(f.children)}
        </li>
      ))}
    </ul>
  );

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => void onDrop(e)}
    >
      <PageHeader
        eyebrow="Bibliotecas"
        title="Biblioteca Documental"
        subtitle="Seus livros, PDFs, anotações e arquivos de jogo — guardados apenas neste navegador."
        actions={
          <>
            <Button variant="ghost" icon={menuOpen ? 'chevronLeft' : 'list'} onClick={() => setMenuOpen((v) => !v)}>
              {menuOpen ? 'Ocultar pastas' : 'Mostrar pastas'}
            </Button>
            <Button icon="folder" onClick={() => setFolderDialog({ mode: 'create' })}>
              Nova pasta
            </Button>
            <Button variant="primary" icon="upload" onClick={() => setImportOpen(true)}>
              Importar
            </Button>
          </>
        }
      />

      <div className={cx(lib.layout, !menuOpen && lib.layoutCollapsed)}>
        {menuOpen && (
          <nav className={lib.sideMenu} aria-label="Pastas da biblioteca">
            <div className={lib.menuHead}>Biblioteca</div>
            <ul className={lib.menuList}>
              {menuItem(SPECIAL.todos, 'Todos os documentos', 'book', docs?.length)}
              {menuItem(SPECIAL.favoritos, 'Favoritos', 'star', favorites?.size)}
              {menuItem(SPECIAL.recentes, 'Recentes', 'history', recents?.length)}
              {menuItem(SPECIAL.semPasta, 'Sem pasta', 'file', docs?.filter((d) => !d.folderId).length)}
            </ul>
            <div className={lib.menuHead} style={{ marginTop: 'var(--space-3)' }}>
              Pastas
            </div>
            {tree && tree.roots.length ? renderTree(tree.roots) : <p className={uiStyles.muted} style={{ padding: '0 var(--space-2)' }}>Nenhuma pasta.</p>}
          </nav>
        )}

        <section style={{ minWidth: 0 }}>
          {currentFolder && (
            <div className={s.breadcrumb} aria-label="Caminho da pasta">
              <button type="button" onClick={() => setParam('pasta', '')}>
                Biblioteca
              </button>
              {breadcrumb.map((f) => (
                <span key={f.id} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <Icon name="chevronRight" size={14} />
                  <button type="button" onClick={() => setParam('pasta', f.id)}>
                    {f.name}
                  </button>
                </span>
              ))}
              <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 4 }}>
                <Button size="sm" variant="ghost" icon="folder" onClick={() => setFolderDialog({ mode: 'create' })}>
                  Subpasta
                </Button>
                <Button size="sm" variant="ghost" icon="edit" onClick={() => setFolderDialog({ mode: 'rename', folder: currentFolder })}>
                  Renomear
                </Button>
                <Button size="sm" variant="ghost" icon="trash" onClick={() => void removeFolder(currentFolder)}>
                  Excluir pasta
                </Button>
              </span>
            </div>
          )}

          <form
            className={lib.toolbar}
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(query);
            }}
          >
            <div style={{ flex: '1 1 260px' }}>
              <SearchInput label="Pesquisar documentos" value={query} onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value) setParam('q', '');
              }} />
            </div>
            <Select aria-label="Formato" value={format} onChange={(e) => setParam('formato', e.target.value)} style={{ width: 'auto' }}>
              <option value="">Todos os formatos</option>
              {Object.values(FORMATS).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </Select>
            <Select aria-label="Ordenar" value={sort} onChange={(e) => setParam('ordem', e.target.value === 'titulo' ? '' : e.target.value)} style={{ width: 'auto' }}>
              <option value="titulo">Título</option>
              <option value="recentes">Lidos recentemente</option>
              <option value="adicionados">Adicionados recentemente</option>
              <option value="tamanho">Tamanho</option>
            </Select>
            <Button type="button" variant="ghost" iconOnly icon={view === 'grade' ? 'list' : 'grid'} onClick={() => setParam('vista', view === 'grade' ? 'lista' : '')}>
              {view === 'grade' ? 'Ver em lista' : 'Ver em grade'}
            </Button>
            <Button type="button" variant={selecting ? 'primary' : 'ghost'} icon="check" onClick={() => {
              setSelecting((v) => !v);
              setSelected(new Set());
            }}>
              Selecionar
            </Button>
          </form>
          <Checkbox label="Pesquisar também no conteúdo dos documentos" checked={inContent} onChange={(e) => setInContent(e.target.checked)} />

          {indexing > 0 && (
            <p className={s.notice} role="status">
              <Icon name="refresh" size={14} /> Indexando o texto de {indexing} documento(s) para a busca…
            </p>
          )}

          {selecting && (
            <div className={s.bulkBar}>
              <strong>{selected.size} selecionado(s)</strong>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(results.map((d) => d.id)))}>
                Selecionar todos ({results.length})
              </Button>
              <Button size="sm" icon="folder" disabled={!selected.size} onClick={() => {
                setMoveTarget(currentFolder?.id ?? null);
                setMoveOpen(true);
              }}>
                Mover
              </Button>
              <Button size="sm" icon="archive" disabled={!selected.size || busy} onClick={() => void exportSelected([...selected])}>
                Exportar ZIP
              </Button>
              <Button size="sm" icon="trash" disabled={!selected.size} onClick={() => void removeSelected()}>
                Excluir
              </Button>
            </div>
          )}

          {(showFoldersAtRoot || currentFolder) && subfolders.length > 0 && (
            <div className={s.grid} style={{ marginBottom: 'var(--space-4)' }}>
              {subfolders.map((f) => (
                <button key={f.id} type="button" className={cx(uiStyles.card, s.folderCard)} onClick={() => setParam('pasta', f.id)}>
                  <Icon name="folder" />
                  <strong>{f.name}</strong>
                  <span className={lib.count} style={{ marginLeft: 'auto' }}>
                    {folderCounts.get(f.id) ?? 0}
                  </span>
                </button>
              ))}
            </div>
          )}

          {docs && docs.length === 0 ? (
            <EmptyState
              icon="book"
              title="A biblioteca está vazia"
              actions={
                <Button variant="primary" icon="upload" onClick={() => setImportOpen(true)}>
                  Importar documentos
                </Button>
              }
            >
              Importe PDFs, EPUBs, documentos de texto, imagens ou um ZIP. Você também pode arrastar arquivos e pastas para esta página.
            </EmptyState>
          ) : results.length === 0 && docs ? (
            <EmptyState icon="search" title={q ? 'Nenhum documento encontrado' : 'Nada aqui'}>
              {q ? (inContent ? 'Tente outros termos.' : 'Tente pesquisar também no conteúdo.') : 'Esta seção ainda não tem documentos.'}
            </EmptyState>
          ) : (
            <div className={view === 'grade' ? s.grid : s.list}>
              {results.map((d) => (
                <DocumentCard
                  key={d.id}
                  doc={d}
                  view={view}
                  favorite={!!favorites?.has(d.id)}
                  onToggleFavorite={() => void toggleFavorite('document', d.id, d.title)}
                  selectable={selecting}
                  selected={selected.has(d.id)}
                  onSelect={(v) => toggleSel(d.id, v)}
                />
              ))}
            </div>
          )}

          {docs && docs.length > 0 && !selecting && (
            <p className={uiStyles.muted} style={{ marginTop: 'var(--space-4)' }}>
              <Button size="sm" variant="ghost" icon="archive" disabled={busy || !results.length} onClick={() => void exportSelected(results.map((d) => d.id))}>
                Exportar {results.length === docs.length ? 'toda a biblioteca' : `estes ${results.length} documento(s)`} em ZIP organizado
              </Button>
            </p>
          )}
        </section>
      </div>

      {dragging && <div className={s.dropOverlay}>Solte para importar</div>}

      <ImportDialog
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setDropped(null);
        }}
        folders={flat}
        defaultFolderId={defaultImportFolder}
        initialSources={dropped}
      />

      <NameDialog
        open={!!folderDialog}
        title={folderDialog?.mode === 'rename' ? 'Renomear pasta' : currentFolder ? `Nova subpasta em "${currentFolder.name}"` : 'Nova pasta'}
        label="Nome da pasta"
        initial={folderDialog?.folder?.name ?? ''}
        confirmLabel={folderDialog?.mode === 'rename' ? 'Renomear' : 'Criar'}
        onClose={() => setFolderDialog(null)}
        onSubmit={async (name) => {
          try {
            if (folderDialog?.mode === 'rename' && folderDialog.folder) await renameFolder(folderDialog.folder.id, name);
            else {
              const f = await createFolder(name, currentFolder?.id ?? null);
              setParam('pasta', f.id);
            }
            setFolderDialog(null);
          } catch (e) {
            notify.error((e as Error).message);
          }
        }}
      />

      <Dialog
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title={`Mover ${selected.size} documento(s)`}
        footer={
          <>
            <Button onClick={() => setMoveOpen(false)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={async () => {
                await moveDocuments([...selected], moveTarget);
                setMoveOpen(false);
                setSelected(new Set());
                notify.success('Documentos movidos.');
              }}
            >
              Mover
            </Button>
          </>
        }
      >
        <Field label="Pasta de destino" htmlFor="move-target">
          <FolderSelect id="move-target" folders={flat} value={moveTarget} onChange={setMoveTarget} />
        </Field>
      </Dialog>
    </div>
  );
}
