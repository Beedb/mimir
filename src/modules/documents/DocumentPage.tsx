/**
 * Detalhes de um documento: metadados, versões (adicionar, principal,
 * comparar, excluir), anotações de todas as versões e exportação.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { getDb } from '@/core/database/db';
import type { AnnotationRecord, DocumentRecord, DocumentVersionRecord } from '@/core/database/types';
import { canExportMarkdown, exportDocumentJson, exportLibraryZip, exportMarkdown, exportOriginal, exportPlainText } from '@/core/documents/export';
import { FORMATS, formatLabel } from '@/core/documents/formats';
import { addVersion, deleteAnnotation, deleteDocuments, deleteVersion, setPrimaryVersion, updateDocument, updateVersionInfo } from '@/core/documents/repository';
import { downloadBlob } from '@/core/import-export/backup';
import { notify } from '@/core/notifications/notify';
import { toggleFavorite } from '@/core/storage/collections';
import { Badge, Button, ButtonLink, Card, EmptyState, Field, Icon, PageHeader, Tabs, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { formatBytes, formatDateTime } from '@/shared/utilities/ids';
import { CompareDialog } from './components/CompareDialog';
import { FolderSelect } from './components/FolderSelect';
import { NameDialog } from './components/NameDialog';
import { locatorLabel, readerLink } from './readers/locators';
import { useFolders } from './useLibraryData';
import s from './documents.module.css';

type Tab = 'info' | 'versoes' | 'anotacoes';

export function DocumentPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('info');
  const doc = useLiveQuery(() => getDb().documents.get(id), [id]);
  const versions = useLiveQuery(() => getDb().documentVersions.where('documentId').equals(id).sortBy('createdAt'), [id]);
  const annotations = useLiveQuery(() => getDb().annotations.where('documentId').equals(id).toArray(), [id]);
  const favorite = useLiveQuery(async () => !!(await getDb().favorites.get(`document:${id}`)), [id]);
  const texts = useLiveQuery(async () => new Set((await getDb().documentTexts.where('documentId').equals(id).primaryKeys()) as string[]), [id]);
  const [busy, setBusy] = useState(false);

  if (doc === undefined || !versions) return null;
  if (!doc) {
    return (
      <EmptyState icon="search" title="Documento não encontrado" actions={<ButtonLink to="/documentos">Voltar à biblioteca</ButtonLink>}>
        Ele pode ter sido excluído.
      </EmptyState>
    );
  }
  const primary = versions.find((v) => v.id === doc.primaryVersionId) ?? versions[0];

  const run = async (fn: () => Promise<{ blob: Blob; name: string }>) => {
    setBusy(true);
    try {
      const { blob, name } = await fn();
      downloadBlob(blob, name);
    } catch (e) {
      notify.error('Falha ao exportar', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Excluir "${doc.title}"`,
      message: `O documento, ${versions.length} versão(ões) e ${annotations?.length ?? 0} anotação(ões) serão apagados deste navegador.`,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteDocuments([doc.id]);
    notify.success('Documento excluído.');
    navigate('/documentos', { replace: true });
  };

  return (
    <>
      <PageHeader
        eyebrow="Biblioteca Documental"
        title={doc.title}
        subtitle={`${formatLabel(doc.format)} · ${formatBytes(doc.size)} · ${versions.length} versão(ões)`}
        actions={
          <>
            <ButtonLink variant="ghost" icon="chevronLeft" to="/documentos">
              Biblioteca
            </ButtonLink>
            <Button variant="ghost" icon="star" aria-pressed={!!favorite} onClick={() => void toggleFavorite('document', doc.id, doc.title)}>
              {favorite ? 'Favorito' : 'Favoritar'}
            </Button>
            <Button variant="ghost" icon="trash" onClick={() => void remove()}>
              Excluir
            </Button>
            <ButtonLink variant="primary" icon="book" to={`/documentos/${doc.id}/ler`}>
              Ler
            </ButtonLink>
          </>
        }
      />
      <div className={s.detailGrid}>
        <div style={{ minWidth: 0 }}>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: 'info', label: 'Informações' },
              { id: 'versoes', label: `Versões (${versions.length})` },
              { id: 'anotacoes', label: `Anotações (${annotations?.length ?? 0})` },
            ]}
          />
          <div style={{ marginTop: 'var(--space-4)' }}>
            {tab === 'info' && <InfoTab doc={doc} />}
            {tab === 'versoes' && <VersionsTab doc={doc} versions={versions} annotations={annotations ?? []} indexed={texts ?? new Set()} />}
            {tab === 'anotacoes' && <AnnotationsTab doc={doc} versions={versions} annotations={annotations ?? []} />}
          </div>
        </div>
        <aside style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <Card style={{ padding: 'var(--space-4)' }}>
            <h3 style={{ marginTop: 0, fontSize: 'var(--text-md)' }}>Exportar</h3>
            <p className={uiStyles.muted} style={{ fontSize: 'var(--text-xs)' }}>
              Da versão principal ({primary?.label}).
            </p>
            <div style={{ display: 'grid', gap: 6 }}>
              {primary && (
                <Button size="sm" icon="download" disabled={busy} onClick={() => void run(() => exportOriginal(primary))}>
                  Arquivo original
                </Button>
              )}
              {primary && FORMATS[primary.format].textual && primary.format !== 'zip' && (
                <Button size="sm" icon="file" disabled={busy} onClick={() => void run(() => exportPlainText(doc, primary))}>
                  Texto (.txt)
                </Button>
              )}
              {primary && canExportMarkdown(primary.format) && (
                <Button size="sm" icon="scroll" disabled={busy} onClick={() => void run(() => exportMarkdown(doc, primary))}>
                  Markdown (.md)
                </Button>
              )}
              <Button size="sm" icon="hash" disabled={busy} onClick={() => void run(() => exportDocumentJson(doc))}>
                Metadados e anotações (.json)
              </Button>
              <Button
                size="sm"
                icon="archive"
                disabled={busy}
                onClick={() => void run(async () => ({ blob: await exportLibraryZip([doc.id]), name: `${doc.title.replace(/[\\/:*?"<>|]+/g, '_')}.zip` }))}
              >
                ZIP com todas as versões
              </Button>
              {primary && ['markdown', 'txt', 'docx', 'odt', 'epub', 'json'].includes(primary.format) && (
                <ButtonLink size="sm" icon="printer" to={`/documentos/${doc.id}/ler?imprimir=1`}>
                  Imprimir ou salvar como PDF
                </ButtonLink>
              )}
            </div>
          </Card>
          <Card style={{ padding: 'var(--space-4)' }}>
            <dl className={s.dl}>
              <dt>Arquivo</dt>
              <dd>{doc.fileName}</dd>
              <dt>Adicionado</dt>
              <dd>{formatDateTime(doc.createdAt)}</dd>
              <dt>Alterado</dt>
              <dd>{formatDateTime(doc.updatedAt)}</dd>
              {doc.lastOpenedAt && (
                <>
                  <dt>Última leitura</dt>
                  <dd>{formatDateTime(doc.lastOpenedAt)}</dd>
                </>
              )}
              {primary?.pageCount && (
                <>
                  <dt>{primary.format === 'pdf' ? 'Páginas' : 'Capítulos'}</dt>
                  <dd>{primary.pageCount}</dd>
                </>
              )}
              <dt>SHA-256</dt>
              <dd className={s.mutedSmall} title={doc.hash}>
                {doc.hash.slice(0, 16)}…
              </dd>
            </dl>
          </Card>
        </aside>
      </div>
    </>
  );
}

function InfoTab({ doc }: { doc: DocumentRecord }) {
  const tree = useFolders();
  const [form, setForm] = useState({ title: doc.title, author: doc.author ?? '', tags: doc.tags.join(', '), description: doc.description ?? '', folderId: doc.folderId });
  useEffect(() => {
    setForm({ title: doc.title, author: doc.author ?? '', tags: doc.tags.join(', '), description: doc.description ?? '', folderId: doc.folderId });
  }, [doc.id, doc.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty =
    form.title !== doc.title || form.author !== (doc.author ?? '') || form.tags !== doc.tags.join(', ') || form.description !== (doc.description ?? '') || form.folderId !== doc.folderId;
  const save = async () => {
    if (!form.title.trim()) return notify.error('O título não pode ficar vazio.');
    await updateDocument(doc.id, {
      title: form.title,
      author: form.author.trim() || undefined,
      description: form.description.trim() || undefined,
      tags: form.tags.split(','),
      folderId: form.folderId,
    });
    notify.success('Informações salvas.');
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Título" htmlFor="doc-title">
        <TextInput id="doc-title" value={form.title} maxLength={300} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 var(--space-4)' }}>
        <Field label="Autor" htmlFor="doc-author">
          <TextInput id="doc-author" value={form.author} maxLength={300} onChange={(e) => setForm({ ...form, author: e.target.value })} />
        </Field>
        <Field label="Pasta" htmlFor="doc-folder">
          <FolderSelect id="doc-folder" folders={tree?.flat ?? []} value={form.folderId} onChange={(folderId) => setForm({ ...form, folderId })} />
        </Field>
      </div>
      <Field label="Etiquetas" htmlFor="doc-tags" help="Separe por vírgulas.">
        <TextInput id="doc-tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
      </Field>
      <Field label="Descrição" htmlFor="doc-desc">
        <TextArea id="doc-desc" rows={4} maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </Field>
      <Button type="submit" variant="primary" icon="check" disabled={!dirty}>
        Salvar
      </Button>
    </form>
  );
}

function VersionsTab({
  doc,
  versions,
  annotations,
  indexed,
}: {
  doc: DocumentRecord;
  versions: DocumentVersionRecord[];
  annotations: AnnotationRecord[];
  indexed: Set<string>;
}) {
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [renaming, setRenaming] = useState<DocumentVersionRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (file: File) => {
    setBusy(true);
    try {
      const v = await addVersion(doc.id, { blob: file, fileName: file.name }, true);
      notify.success(`Versão adicionada: ${v.label}`, 'Ela agora é a versão principal.');
    } catch (e) {
      notify.error('Não foi possível adicionar a versão', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (v: DocumentVersionRecord) => {
    const count = annotations.filter((a) => a.targetId === v.id).length;
    const ok = await confirm({
      title: `Excluir a versão "${v.label}"`,
      message: `O arquivo desta versão${count ? ` e ${count} anotação(ões) ligadas a ela` : ''} serão apagados.`,
      confirmLabel: 'Excluir versão',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteVersion(v.id);
    } catch (e) {
      notify.error((e as Error).message);
    }
  };

  const sorted = [...versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <div className={uiStyles.row} style={{ marginBottom: 'var(--space-3)', flexWrap: 'wrap' }}>
        <Button icon="plus" disabled={busy} onClick={() => fileInput.current?.click()}>
          Adicionar versão
        </Button>
        <input
          ref={fileInput}
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void add(f);
          }}
        />
        <Button icon="compare" disabled={versions.length < 2} onClick={() => setCompareOpen(true)}>
          Comparar versões
        </Button>
      </div>
      <p className={uiStyles.muted}>Cada versão guarda o arquivo original intacto. As anotações ficam ligadas à versão em que foram feitas.</p>
      <div className={s.versionList}>
        {sorted.map((v) => {
          const isPrimary = v.id === doc.primaryVersionId;
          const count = annotations.filter((a) => a.targetId === v.id).length;
          return (
            <div key={v.id} className={cx(s.version, isPrimary && s.versionPrimary)}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>{v.label}</strong>
                  {isPrimary && <Badge tone="accent">Principal</Badge>}
                  {v.format !== doc.format && <Badge>{formatLabel(v.format)}</Badge>}
                  {FORMATS[v.format].textual && !indexed.has(v.id) && <Badge tone="warning">Indexando…</Badge>}
                </div>
                <div className={s.meta}>
                  <span>{v.fileName}</span>
                  <span>{formatBytes(v.size)}</span>
                  <span>{formatDateTime(v.createdAt)}</span>
                  {v.pageCount && <span>{v.pageCount} {v.format === 'pdf' ? 'pág.' : 'cap.'}</span>}
                  {count > 0 && <span>{count} anotação(ões)</span>}
                  <span title={v.hash}>#{v.hash.slice(0, 10)}</span>
                </div>
                {v.note && <p className={uiStyles.muted}>{v.note}</p>}
              </div>
              <div className={s.versionActions}>
                <ButtonLink size="sm" variant="ghost" icon="book" to={`/documentos/${doc.id}/ler?versao=${v.id}`}>
                  Ler
                </ButtonLink>
                {!isPrimary && (
                  <Button size="sm" variant="ghost" icon="check" onClick={() => void setPrimaryVersion(doc.id, v.id)}>
                    Tornar principal
                  </Button>
                )}
                <Button size="sm" variant="ghost" iconOnly icon="download" onClick={async () => {
                    const { blob, name } = await exportOriginal(v);
                    downloadBlob(blob, name);
                  }}>
                  Baixar original
                </Button>
                <Button size="sm" variant="ghost" iconOnly icon="edit" onClick={() => setRenaming(v)}>
                  Renomear versão
                </Button>
                {versions.length > 1 && (
                  <Button size="sm" variant="ghost" iconOnly icon="trash" onClick={() => void remove(v)}>
                    Excluir versão
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <CompareDialog open={compareOpen} onClose={() => setCompareOpen(false)} versions={versions} />
      <NameDialog
        open={!!renaming}
        title="Renomear versão"
        label="Nome da versão"
        initial={renaming?.label ?? ''}
        onClose={() => setRenaming(null)}
        onSubmit={async (label) => {
          if (renaming) await updateVersionInfo(renaming.id, { label, note: renaming.note });
          setRenaming(null);
        }}
      />
    </>
  );
}

function AnnotationsTab({ doc, versions, annotations }: { doc: DocumentRecord; versions: DocumentVersionRecord[]; annotations: AnnotationRecord[] }) {
  if (!annotations.length) {
    return (
      <EmptyState icon="note" title="Nenhuma anotação">
        Abra o leitor para criar anotações por página, marcadores e destaques.
      </EmptyState>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      {versions.map((v) => {
        const list = annotations
          .filter((a) => a.targetId === v.id)
          .sort((a, b) => (a.locator.page ?? a.locator.chapter ?? 0) - (b.locator.page ?? b.locator.chapter ?? 0) || (a.locator.scroll ?? 0) - (b.locator.scroll ?? 0));
        if (!list.length) return null;
        return (
          <section key={v.id}>
            <h3 style={{ fontSize: 'var(--text-md)' }}>
              {v.label} {v.id === doc.primaryVersionId && <Badge tone="accent">Principal</Badge>}
            </h3>
            <div className={s.list}>
              {list.map((a) => (
                <Card key={a.id} style={{ padding: 'var(--space-3)', display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <Icon name={a.kind === 'bookmark' ? 'bookmark' : a.kind === 'highlight' ? 'highlighter' : 'note'} size={16} />
                    <Link to={readerLink(doc.id, v.id, a.locator, a.id)}>{locatorLabel(v.format, a.locator)}</Link>
                    <span className={s.mutedSmall} style={{ marginLeft: 'auto' }}>
                      {formatDateTime(a.updatedAt)}
                    </span>
                    <Button size="sm" variant="ghost" iconOnly icon="trash" onClick={() => void deleteAnnotation(a.id)}>
                      Excluir anotação
                    </Button>
                  </div>
                  {a.quote && <blockquote style={{ margin: 0, paddingLeft: 'var(--space-3)', borderLeft: '3px solid var(--gold)' }}>{a.quote}</blockquote>}
                  {a.comment && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{a.comment}</p>}
                </Card>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
