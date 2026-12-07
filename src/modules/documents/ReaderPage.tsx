/**
 * Leitor de documentos: escolhe o leitor adequado ao formato e oferece
 * sumário, navegação, busca, zoom/fonte, temas, tela cheia, anotações,
 * marcadores, destaques e posição de leitura salva.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import type { AnnotationColor, AnnotationRecord, Locator } from '@/core/database/types';
import { exportOriginal } from '@/core/documents/export';
import { addAnnotation, getFileBlob, markOpened, saveReadingPosition } from '@/core/documents/repository';
import { downloadBlob } from '@/core/import-export/backup';
import { notify } from '@/core/notifications/notify';
import { Button, ButtonLink, EmptyState, Icon, Select } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { ImportDialog } from './components/ImportDialog';
import { AnnotationsPanel, ColorPicker } from './readers/AnnotationsPanel';
import { FlowReader } from './readers/FlowReader';
import { ImageReader } from './readers/ImageReader';
import { locatorFromParams, locatorLabel } from './readers/locators';
import { PdfReader } from './readers/PdfReader';
import type { ReaderHandle, ReaderInfo, ReaderLocation, TocEntry } from './readers/types';
import { ZipReader } from './readers/ZipReader';
import { useFolders } from './useLibraryData';
import s from './readers/reader.module.css';

export function ReaderPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, update } = useSettings();
  const docSettings = settings.documents;
  const doc = useLiveQuery(() => getDb().documents.get(id), [id]);
  const versions = useLiveQuery(() => getDb().documentVersions.where('documentId').equals(id).sortBy('createdAt'), [id]);
  const version = useMemo(() => {
    if (!doc || !versions) return undefined;
    return versions.find((v) => v.id === params.get('versao')) ?? versions.find((v) => v.id === doc.primaryVersionId) ?? versions[0];
  }, [doc, versions, params]);
  const versionId = version?.id;
  const annotations = useLiveQuery(
    async () => (versionId ? getDb().annotations.where('[targetType+targetId]').equals(['documentVersion', versionId]).toArray() : []),
    [versionId],
  );

  const [loaded, setLoaded] = useState<{ fileId: string; blob: Blob } | null>(null);
  // O arquivo só vale para a versão que o carregou (evita entregar o arquivo
  // anterior a um leitor de outro formato durante a troca de documento).
  const blob = loaded && version && loaded.fileId === version.fileId ? loaded.blob : null;
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<ReaderInfo | null>(null);
  const [loc, setLoc] = useState<ReaderLocation | null>(null);
  const [tocOpen, setTocOpen] = useState(() => window.innerWidth > 1100);
  const [annOpen, setAnnOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<{ total: number; active: number } | null>(null);
  const [color, setColor] = useState<AnnotationColor>('gold');
  const [focus, setFocus] = useState<AnnotationRecord | null>(null);
  const [pageInput, setPageInput] = useState('');
  const [zipImport, setZipImport] = useState(false);
  const readerRef = useRef<ReaderHandle>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<number>(0);
  const tree = useFolders();

  // Carregar arquivo da versão.
  const fileIdToLoad = version?.fileId;
  useEffect(() => {
    if (!fileIdToLoad) return;
    let alive = true;
    setInfo(null);
    setError(null);
    setHits(null);
    setQuery('');
    const fileId = fileIdToLoad;
    getFileBlob(fileId)
      .then((b) => alive && setLoaded({ fileId, blob: b }))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [versionId, fileIdToLoad]);

  useEffect(() => {
    if (doc?.id) void markOpened(doc.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id]);

  // Posição inicial: URL > posição salva > início. Calculada uma vez por versão.
  const docLoaded = !!doc;
  const initial = useMemo<Locator | null>(
    () => (doc && versionId ? (locatorFromParams(params) ?? (docSettings.rememberPosition ? (doc.positions?.[versionId]?.locator ?? null) : null)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [versionId, docLoaded],
  );

  const onLocation = useCallback(
    (l: ReaderLocation) => {
      setLoc(l);
      if (!docSettings.rememberPosition || !doc || !versionId) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveReadingPosition(doc.id, versionId, { locator: l.locator, progress: Number(l.progress.toFixed(4)) }), 700);
    },
    [doc, versionId, docSettings.rememberPosition],
  );

  // Após o leitor ficar pronto: foco em anotação (?anotacao=) e impressão (?imprimir=1).
  useEffect(() => {
    if (!info || !annotations) return;
    const annId = params.get('anotacao');
    if (annId) {
      const a = annotations.find((x) => x.id === annId);
      if (a) {
        setFocus(a);
        setAnnOpen(true);
        setTimeout(() => readerRef.current?.goTo(a.locator, { annotation: a }), 50);
      }
    }
    if (params.get('imprimir') === '1' && info.canPrint) setTimeout(() => readerRef.current?.print?.(), 300);
    if (annId || params.get('imprimir')) {
      const next = new URLSearchParams(params);
      next.delete('anotacao');
      next.delete('imprimir');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, annotations === undefined]);

  // Atalhos: Ctrl+F busca; setas para página/capítulo quando o foco não está num campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (loc) setPageInput(String(loc.position));
  }, [loc?.position]); // eslint-disable-line react-hooks/exhaustive-deps

  if (doc === undefined || versions === undefined) return null;
  if (!doc || !version) {
    return (
      <EmptyState icon="search" title="Documento não encontrado" actions={<ButtonLink to="/documentos">Voltar à biblioteca</ButtonLink>}>
        Ele pode ter sido excluído.
      </EmptyState>
    );
  }

  const unit = info?.unit;
  const goPosition = (n: number) => {
    if (!info) return;
    const target = Math.min(Math.max(1, n), info.total);
    readerRef.current?.goTo(unit === 'página' ? { page: target } : { chapter: target - 1 });
  };

  const runSearch = async () => {
    const q = query.trim();
    if (!q) {
      readerRef.current?.clearSearch();
      setHits(null);
      return;
    }
    const total = (await readerRef.current?.search(q)) ?? 0;
    setHits({ total, active: total ? 0 : -1 });
    if (total) readerRef.current?.showHit(0);
  };
  const stepHit = (dir: 1 | -1) => {
    if (!hits?.total) return;
    const next = (hits.active + dir + hits.total) % hits.total;
    setHits({ ...hits, active: next });
    readerRef.current?.showHit(next);
  };

  const addHighlight = async () => {
    const sel = readerRef.current?.selection();
    if (!sel) return notify.info('Selecione um trecho do texto para destacar.');
    await addAnnotation(version.id, { kind: 'highlight', locator: sel.locator, quote: sel.quote, occurrence: sel.occurrence, color });
    window.getSelection()?.removeAllRanges();
    setAnnOpen(true);
  };
  const addBookmark = async () => {
    if (!loc) return;
    await addAnnotation(version.id, { kind: 'bookmark', locator: loc.locator });
    notify.success('Marcador adicionado', locatorLabel(version.format, loc.locator));
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void shellRef.current?.requestFullscreen?.().catch(() => notify.error('Tela cheia não permitida pelo navegador.'));
  };

  const setVersion = (vid: string) => {
    const next = new URLSearchParams();
    if (vid !== doc.primaryVersionId) next.set('versao', vid);
    setParams(next);
  };

  const isFlow = ['markdown', 'txt', 'json', 'docx', 'odt', 'epub'].includes(version.format);
  const fontStep = (delta: number) => {
    if (delta === 0) return void update('documents', { fontSize: 17 });
    void update('documents', { fontSize: Math.min(28, Math.max(12, docSettings.fontSize + (delta > 0 ? 1 : -1))) });
  };

  const common = {
    blob: blob!,
    title: doc.title,
    initial,
    annotations: annotations ?? [],
    focus,
    onReady: setInfo,
    onLocation,
    onError: setError,
  };

  const selectToc = (t: TocEntry) => {
    readerRef.current?.goTo(t.locator, { anchor: t.anchor });
    if (window.innerWidth <= 860) setTocOpen(false);
  };
  const currentLocLabel = loc ? locatorLabel(version.format, loc.locator) : '';

  return (
    <div ref={shellRef} className={s.shell} data-theme={docSettings.readerTheme}>
      <div className={s.toolbar} role="toolbar" aria-label="Ferramentas de leitura">
        <div className={s.toolbarTitle}>
          <Button size="sm" variant="ghost" iconOnly icon="chevronLeft" onClick={() => navigate(`/documentos/${doc.id}`)}>
            Voltar aos detalhes
          </Button>
          <strong title={doc.title}>{doc.title}</strong>
          {versions.length > 1 && (
            <Select aria-label="Versão" value={version.id} onChange={(e) => setVersion(e.target.value)}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                  {v.id === doc.primaryVersionId ? ' (principal)' : ''}
                </option>
              ))}
            </Select>
          )}
        </div>

        {!!info?.toc.length && (
          <Button size="sm" variant={tocOpen ? 'primary' : 'ghost'} icon="sidebar" onClick={() => setTocOpen((v) => !v)} aria-pressed={tocOpen}>
            Sumário
          </Button>
        )}

        {unit && info && info.total > 1 && (
          <span className={s.group}>
            <Button size="sm" variant="ghost" iconOnly icon="chevronUp" onClick={() => goPosition((loc?.position ?? 1) - 1)}>
              {unit === 'página' ? 'Página anterior' : 'Capítulo anterior'}
            </Button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                goPosition(Number(pageInput) || 1);
              }}
            >
              <input className={cx(s.pageInput)} aria-label={unit === 'página' ? 'Página' : 'Capítulo'} inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))} />
            </form>
            <span className={s.small}>/ {info.total}</span>
            <Button size="sm" variant="ghost" iconOnly icon="chevronDown" onClick={() => goPosition((loc?.position ?? 1) + 1)}>
              {unit === 'página' ? 'Próxima página' : 'Próximo capítulo'}
            </Button>
          </span>
        )}

        {version.format !== 'image' && version.format !== 'svg' && version.format !== 'zip' && (
          <form
            className={cx(s.group, s.searchBox)}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <input
              ref={searchRef}
              type="search"
              aria-label="Buscar no documento"
              placeholder="Buscar…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (!e.target.value) {
                  readerRef.current?.clearSearch();
                  setHits(null);
                }
              }}
            />
            {hits && (
              <span className={s.small} aria-live="polite">
                {hits.total ? `${hits.active + 1}/${hits.total}` : '0'}
              </span>
            )}
            <Button size="sm" variant="ghost" iconOnly icon="chevronUp" disabled={!hits?.total} onClick={() => stepHit(-1)}>
              Ocorrência anterior
            </Button>
            <Button size="sm" variant="ghost" iconOnly icon="chevronDown" disabled={!hits?.total} onClick={() => stepHit(1)}>
              Próxima ocorrência
            </Button>
          </form>
        )}

        <span className={s.group}>
          {info?.zoomable ? (
            <>
              <Button size="sm" variant="ghost" iconOnly icon="zoomOut" onClick={() => readerRef.current?.zoom(-1)}>
                Diminuir zoom
              </Button>
              <Button size="sm" variant="ghost" onClick={() => readerRef.current?.zoom('fit')} title="Ajustar à largura">
                Ajustar
              </Button>
              <Button size="sm" variant="ghost" iconOnly icon="zoomIn" onClick={() => readerRef.current?.zoom(1)}>
                Aumentar zoom
              </Button>
              {(version.format === 'image' || version.format === 'svg') && (
                <Button size="sm" variant="ghost" iconOnly icon="rotate" onClick={() => readerRef.current?.zoom(0)}>
                  Girar
                </Button>
              )}
            </>
          ) : isFlow ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => fontStep(-1)} aria-label="Diminuir texto">
                A−
              </Button>
              <span className={s.small}>{docSettings.fontSize}px</span>
              <Button size="sm" variant="ghost" onClick={() => fontStep(1)} aria-label="Aumentar texto">
                A+
              </Button>
              <Select
                aria-label="Espaçamento entre linhas"
                value={String(docSettings.lineHeight)}
                onChange={(e) => void update('documents', { lineHeight: Number(e.target.value) })}
              >
                {[1.3, 1.5, 1.65, 1.8, 2].map((v) => (
                  <option key={v} value={v}>
                    ↕ {v}
                  </option>
                ))}
                {![1.3, 1.5, 1.65, 1.8, 2].includes(docSettings.lineHeight) && <option value={docSettings.lineHeight}>↕ {docSettings.lineHeight}</option>}
              </Select>
            </>
          ) : null}
          <Select aria-label="Tema de leitura" value={docSettings.readerTheme} onChange={(e) => void update('documents', { readerTheme: e.target.value as typeof docSettings.readerTheme })}>
            <option value="escuro">Escuro</option>
            <option value="claro">Claro</option>
            <option value="sepia">Sépia</option>
          </Select>
        </span>

        <span className={s.group}>
          {info?.canHighlight && (
            <>
              <ColorPicker value={color} onChange={setColor} />
              <Button size="sm" variant="ghost" icon="highlighter" onMouseDown={(e) => e.preventDefault()} onClick={() => void addHighlight()}>
                Destacar
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" iconOnly icon="bookmark" disabled={!loc} onClick={() => void addBookmark()}>
            Adicionar marcador aqui
          </Button>
          <Button size="sm" variant={annOpen ? 'primary' : 'ghost'} icon="note" aria-pressed={annOpen} onClick={() => setAnnOpen((v) => !v)}>
            {annotations?.length ?? 0}
          </Button>
        </span>

        <span className={s.group}>
          {info?.canPrint && (
            <Button size="sm" variant="ghost" iconOnly icon="printer" onClick={() => readerRef.current?.print?.()}>
              Imprimir ou salvar como PDF
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            icon="download"
            onClick={async () => {
              const { blob: b, name } = await exportOriginal(version);
              downloadBlob(b, name);
            }}
          >
            Baixar arquivo original
          </Button>
          <Button size="sm" variant="ghost" iconOnly icon="maximize" onClick={toggleFullscreen}>
            Tela cheia
          </Button>
        </span>
      </div>

      <div className={s.body}>
        {tocOpen && !!info?.toc.length ? (
          <nav className={s.panel} aria-label="Sumário">
            <h2 className={s.panelTitle}>Sumário</h2>
            <ul className={s.toc}>
              {info.toc.map((t, i) => {
                const active = loc && (t.locator.page ? t.locator.page === loc.position : t.locator.chapter !== undefined && t.locator.chapter + 1 === loc.position && !t.anchor);
                return (
                  <li key={i}>
                    <button type="button" className={cx(active && s.tocActive)} style={{ paddingLeft: 6 + (t.level - 1) * 14 }} onClick={() => selectToc(t)}>
                      {t.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : (
          <span />
        )}

        <div className={s.content}>
          {error ? (
            <div className={s.error} role="alert">
              <div>
                <Icon name="alert" size={28} />
                <p>{error}</p>
                <Button
                  icon="download"
                  onClick={async () => {
                    const { blob: b, name } = await exportOriginal(version);
                    downloadBlob(b, name);
                  }}
                >
                  Baixar o arquivo original
                </Button>
              </div>
            </div>
          ) : !blob ? (
            <div className={s.loading}>Carregando…</div>
          ) : version.format === 'pdf' ? (
            <PdfReader key={version.id} ref={readerRef} {...common} />
          ) : isFlow ? (
            <FlowReader
              key={version.id}
              ref={readerRef}
              {...common}
              format={version.format}
              fontSize={docSettings.fontSize}
              lineHeight={docSettings.lineHeight}
              onFontSize={fontStep}
            />
          ) : version.format === 'image' || version.format === 'svg' ? (
            <ImageReader key={version.id} ref={readerRef} {...common} svg={version.format === 'svg'} />
          ) : (
            <ZipReader key={version.id} ref={readerRef} {...common} onImport={() => setZipImport(true)} />
          )}
        </div>

        {annOpen ? (
          <aside className={cx(s.panel, s.panelRight)} aria-label="Anotações">
            <AnnotationsPanel
              annotations={annotations ?? []}
              format={version.format}
              locationLabel={currentLocLabel || 'este documento'}
              focusId={focus?.id}
              onSelect={(a) => {
                setFocus(a);
                readerRef.current?.goTo(a.locator, { annotation: a });
              }}
              onAddNote={async (text) => {
                await addAnnotation(version.id, { kind: 'note', locator: loc?.locator ?? {}, comment: text });
              }}
            />
          </aside>
        ) : (
          <span />
        )}
      </div>

      {version.format === 'zip' && blob && (
        <ImportDialog
          open={zipImport}
          onClose={() => setZipImport(false)}
          folders={tree?.flat ?? []}
          defaultFolderId={doc.folderId}
          initialSources={zipImport ? [{ file: blob, name: version.fileName, dir: '' }] : null}
        />
      )}
    </div>
  );
}
