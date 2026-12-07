/**
 * Importação de documentos com revisão: arquivos, pastas e ZIP.
 * Mostra formato detectado, título, duplicatas e a ação de cada arquivo
 * antes de gravar qualquer coisa.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '@/app/providers/SettingsProvider';
import { ACCEPT_ATTRIBUTE, formatLabel } from '@/core/documents/formats';
import { analyzeImport, commitImport, type ImportAction, type ImportCandidate, type ImportReport, type ImportSource } from '@/core/documents/importer';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Checkbox, Dialog, Field, FileDrop, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { formatBytes } from '@/shared/utilities/ids';
import type { FolderNode } from '../useLibraryData';
import { FolderSelect } from './FolderSelect';
import s from '../documents.module.css';

type Step = 'pick' | 'analyzing' | 'review' | 'importing' | 'done';

const ACTION_LABEL: Record<ImportAction, string> = {
  import: 'Importar',
  ignore: 'Ignorar',
  replace: 'Substituir o existente',
  keepBoth: 'Manter ambos',
  newVersion: 'Adicionar como nova versão',
};

function actionsFor(c: ImportCandidate): ImportAction[] {
  if (c.error) return ['ignore'];
  if (!c.duplicate) return ['import', 'ignore'];
  if (c.duplicate.inBatch) return ['ignore', 'keepBoth'];
  return ['ignore', 'replace', 'keepBoth', 'newVersion'];
}

/** Converte arquivos escolhidos (com webkitRelativePath) em fontes de importação. */
export function filesToSources(files: File[]): ImportSource[] {
  return files.map((f) => {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const dir = rel.split('/').slice(0, -1).join('/');
    return { file: f, name: f.name, dir };
  });
}

/** Lê arquivos e pastas arrastados (percorre diretórios). */
export async function sourcesFromDataTransfer(dt: DataTransfer): Promise<ImportSource[]> {
  const items = [...dt.items].filter((i) => i.kind === 'file');
  const entries = items.map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() ?? null);
  if (!entries.some((e) => e?.isDirectory)) return filesToSources([...dt.files]);
  const out: ImportSource[] = [];
  const readDir = (dir: FileSystemDirectoryEntry) =>
    new Promise<FileSystemEntry[]>((resolve, reject) => {
      const reader = dir.createReader();
      const all: FileSystemEntry[] = [];
      const next = () => reader.readEntries((batch) => (batch.length ? (all.push(...batch), next()) : resolve(all)), reject);
      next();
    });
  const walk = async (entry: FileSystemEntry, path: string) => {
    if (out.length > 10000) return;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ file, name: file.name, dir: path });
    } else if (entry.isDirectory) {
      for (const child of await readDir(entry as FileSystemDirectoryEntry)) await walk(child, [path, entry.name].filter(Boolean).join('/'));
    }
  };
  for (const e of entries) if (e) await walk(e, '');
  return out;
}

export function ImportDialog({
  open,
  onClose,
  folders,
  defaultFolderId,
  initialSources,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  folders: FolderNode[];
  defaultFolderId: string | null;
  initialSources?: ImportSource[] | null;
  onImported?: (report: ImportReport) => void;
}) {
  const { settings } = useSettings();
  const [step, setStep] = useState<Step>('pick');
  const [expandZips, setExpandZips] = useState(true);
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [folderId, setFolderId] = useState<string | null>(defaultFolderId);
  const [keepStructure, setKeepStructure] = useState(true);
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [report, setReport] = useState<ImportReport | null>(null);
  const dirInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep('pick');
    setCandidates([]);
    setErrors([]);
    setReport(null);
    setFolderId(defaultFolderId);
  }, [open, defaultFolderId]);

  useEffect(() => {
    dirInput.current?.setAttribute('webkitdirectory', '');
    dirInput.current?.setAttribute('directory', '');
  });

  const analyze = async (sources: ImportSource[]) => {
    if (!sources.length) return;
    setStep('analyzing');
    try {
      const result = await analyzeImport(sources, { expandZips });
      setCandidates(result.candidates);
      setErrors(result.errors);
      if (!settings.files.importReview && result.candidates.length) await commit(result.candidates);
      else setStep('review');
    } catch (e) {
      notify.error('Falha ao analisar os arquivos', (e as Error).message);
      setStep('pick');
    }
  };

  useEffect(() => {
    if (open && initialSources?.length) void analyze(initialSources);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSources]);

  const commit = async (list = candidates) => {
    setStep('importing');
    setProgress([0, list.length]);
    try {
      const r = await commitImport(list, { folderId, keepStructure, onProgress: (d, t) => setProgress([d, t]) });
      setReport(r);
      setStep('done');
      onImported?.(r);
      if (!r.failed.length) notify.success('Importação concluída', `${r.imported + r.replaced + r.versions} arquivo(s) gravado(s).`);
    } catch (e) {
      notify.error('Falha na importação', (e as Error).message);
      setStep('review');
    }
  };

  const update = (key: string, patch: Partial<ImportCandidate>) => setCandidates((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const stats = useMemo(() => {
    const dup = candidates.filter((c) => c.duplicate).length;
    const err = candidates.filter((c) => c.error).length;
    const toWrite = candidates.filter((c) => c.action !== 'ignore').length;
    const large = candidates.filter((c) => c.size > settings.files.largeFileWarningMB * 1024 * 1024).length;
    const hasDirs = candidates.some((c) => c.dir);
    return { dup, err, toWrite, large, hasDirs };
  }, [candidates, settings.files.largeFileWarningMB]);

  const setAllDuplicates = (action: ImportAction) =>
    setCandidates((list) => list.map((c) => (c.duplicate && actionsFor(c).includes(action) ? { ...c, action } : c)));

  const busy = step === 'analyzing' || step === 'importing';

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title="Importar documentos"
      wide
      footer={
        step === 'review' ? (
          <>
            <Button onClick={() => setStep('pick')}>Voltar</Button>
            <Button variant="primary" icon="upload" disabled={!stats.toWrite} onClick={() => void commit()}>
              Importar {stats.toWrite} arquivo(s)
            </Button>
          </>
        ) : step === 'done' ? (
          <Button variant="primary" onClick={onClose}>
            Concluir
          </Button>
        ) : (
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
        )
      }
    >
      {step === 'pick' && (
        <>
          <FileDrop multiple accept={ACCEPT_ATTRIBUTE} onFiles={(files) => void analyze(filesToSources(files))}>
            <span>Arraste arquivos ou clique para escolher</span>
            <span className={uiStyles.muted}>PDF, EPUB, DOCX, ODT, Markdown, TXT, JSON, PNG, JPG, WEBP, SVG e ZIP</span>
          </FileDrop>
          <div className={uiStyles.row} style={{ marginTop: 'var(--space-3)' }}>
            <Button icon="folder" onClick={() => dirInput.current?.click()}>
              Escolher uma pasta inteira
            </Button>
            <input
              ref={dirInput}
              type="file"
              hidden
              multiple
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = '';
                void analyze(filesToSources(files));
              }}
            />
          </div>
          <Checkbox label="Extrair o conteúdo de arquivos ZIP (desmarque para guardar o ZIP como documento)" checked={expandZips} onChange={(e) => setExpandZips(e.target.checked)} />
          <p className={uiStyles.muted}>
            Nada é gravado antes da revisão. Os arquivos originais são preservados sem alteração; duplicatas são identificadas por hash (idênticas) e por nome,
            tamanho e formato (prováveis).
          </p>
        </>
      )}

      {step === 'analyzing' && <p className={s.notice}>Analisando arquivos — verificando formato, integridade e duplicatas…</p>}

      {step === 'review' && (
        <>
          <div className={s.stats}>
            <Badge>{candidates.length} arquivo(s)</Badge>
            {stats.dup > 0 && <Badge tone="warning">{stats.dup} duplicata(s)</Badge>}
            {stats.err > 0 && <Badge tone="invalid">{stats.err} com erro</Badge>}
            {stats.large > 0 && <Badge tone="warning">{stats.large} acima de {settings.files.largeFileWarningMB} MB</Badge>}
          </div>
          {errors.map((e) => (
            <p key={e} className={s.errorText}>
              {e}
            </p>
          ))}
          <div className={uiStyles.row} style={{ alignItems: 'end', flexWrap: 'wrap' }}>
            <Field label="Pasta de destino" htmlFor="imp-folder">
              <FolderSelect id="imp-folder" folders={folders} value={folderId} onChange={setFolderId} rootLabel="Raiz da biblioteca" />
            </Field>
            {stats.dup > 0 && (
              <Field label="Para todas as duplicatas" htmlFor="imp-dup">
                <Select id="imp-dup" value="" onChange={(e) => e.target.value && setAllDuplicates(e.target.value as ImportAction)}>
                  <option value="">Escolher…</option>
                  <option value="ignore">Ignorar</option>
                  <option value="replace">Substituir o existente</option>
                  <option value="keepBoth">Manter ambos</option>
                  <option value="newVersion">Adicionar como nova versão</option>
                </Select>
              </Field>
            )}
          </div>
          {stats.hasDirs && <Checkbox label="Recriar a estrutura de pastas de origem" checked={keepStructure} onChange={(e) => setKeepStructure(e.target.checked)} />}
          <div className={s.reviewScroll}>
            <table className={s.reviewTable}>
              <thead>
                <tr>
                  <th>Arquivo</th>
                  <th>Formato</th>
                  <th>Título</th>
                  <th>Situação</th>
                  <th>Ação</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => (
                  <tr key={c.key}>
                    <td>
                      <div style={{ overflowWrap: 'anywhere' }}>{c.name}</div>
                      <div className={s.mutedSmall}>
                        {c.dir && `${c.dir} · `}
                        {formatBytes(c.size)}
                        {c.archive && ` · ${c.archive.versions.length} versão(ões), ${c.archive.versions.reduce((n, v) => n + v.annotations.length, 0)} anotação(ões)`}
                      </div>
                    </td>
                    <td>{c.format ? formatLabel(c.format) : '—'}</td>
                    <td>
                      <TextInput aria-label={`Título de ${c.name}`} value={c.title} maxLength={300} disabled={!!c.error} onChange={(e) => update(c.key, { title: e.target.value })} />
                    </td>
                    <td>
                      {c.error ? (
                        <span className={s.errorText}>{c.error}</span>
                      ) : c.duplicate ? (
                        <span className={s.warnText}>
                          {c.duplicate.inBatch ? 'Repetido neste lote' : c.duplicate.kind === 'identical' ? 'Idêntico a' : 'Provável duplicata de'} “{c.duplicate.title}”
                        </span>
                      ) : (
                        <span className={s.mutedSmall}>Novo</span>
                      )}
                    </td>
                    <td>
                      <Select aria-label={`Ação para ${c.name}`} value={c.action} disabled={!!c.error} onChange={(e) => update(c.key, { action: e.target.value as ImportAction })}>
                        {actionsFor(c).map((a) => (
                          <option key={a} value={a}>
                            {ACTION_LABEL[a]}
                          </option>
                        ))}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={uiStyles.muted}>
            “Substituir” troca o arquivo do documento existente e remove as versões e anotações antigas. “Nova versão” mantém tudo e torna o arquivo novo a versão
            principal.
          </p>
        </>
      )}

      {step === 'importing' && (
        <p className={s.notice}>
          Gravando {progress[0]} de {progress[1]}…
        </p>
      )}

      {step === 'done' && report && (
        <>
          <div className={s.stats}>
            <Badge tone="valid">{report.imported} novo(s)</Badge>
            {report.replaced > 0 && <Badge>{report.replaced} substituído(s)</Badge>}
            {report.versions > 0 && <Badge>{report.versions} nova(s) versão(ões)</Badge>}
            <Badge>{report.ignored} ignorado(s)</Badge>
            {report.failed.length > 0 && <Badge tone="invalid">{report.failed.length} falha(s)</Badge>}
          </div>
          {report.failed.map((f) => (
            <p key={f.name} className={s.errorText}>
              {f.name}: {f.error}
            </p>
          ))}
          <p className={uiStyles.muted}>O texto dos documentos é indexado em segundo plano para a busca no conteúdo.</p>
        </>
      )}
    </Dialog>
  );
}
