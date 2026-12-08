/**
 * Armazenamento, backup, restauração, histórico e privacidade.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { DATA_TABLES, getDb, requestPersistentStorage, storageEstimate, type DataTable } from '@/core/database/db';
import { listHistory, undo } from '@/core/history/history';
import {
  analyzeRestore,
  BACKUP_GROUPS,
  backupFilename,
  backupToBlob,
  createBackup,
  downloadBlob,
  parseBackup,
  restoreBackup,
  type ConflictStrategy,
  type ParsedBackup,
  type TableAnalysis,
} from '@/core/import-export/backup';
import { deleteOrphanFiles, findOrphanFiles } from '@/core/files/files';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Checkbox, Dialog, FileDrop, Select, uiStyles } from '@/shared/components/uiAll';
import { formatBytes, formatDateTime } from '@/shared/utilities/ids';
import s from '../settings.module.css';

const TABLE_LABEL: Record<DataTable, string> = {
  settings: 'Configurações',
  history: 'Histórico',
  files: 'Arquivos',
  favorites: 'Favoritos',
  recents: 'Recentes',
  systems: 'Sistemas',
  packages: 'Pacotes',
  packageVersions: 'Versões de pacotes',
  contents: 'Assuntos',
  characters: 'Personagens',
  sheets: 'Fichas',
  campaigns: 'Campanhas',
  sessions: 'Sessões',
  documents: 'Documentos',
  documentVersions: 'Versões de documentos',
  documentTexts: 'Índice de texto dos documentos',
  annotations: 'Anotações',
  folders: 'Pastas',
  npcs: 'NPCs',
  enemies: 'Inimigos',
  images: 'Imagens',
  maps: 'Mapas',
  combats: 'Combates',
  preparations: 'Preparações',
  randomLists: 'Listas aleatórias',
  generated: 'Resultados salvos',
};

export function StorageSection() {
  const { settings, update } = useSettings();
  const confirm = useConfirm();
  const [estimate, setEstimate] = useState<Awaited<ReturnType<typeof storageEstimate>>>(null);
  const [groups, setGroups] = useState<string[]>(BACKUP_GROUPS.map((g) => g.id));
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<{ parsed: ParsedBackup; analysis: TableAnalysis[] } | null>(null);
  const counts = useLiveQuery(async () => Object.fromEntries(await Promise.all(DATA_TABLES.map(async (t) => [t, await getDb().table(t).count()] as const))), []);
  const history = useLiveQuery(() => listHistory({ limit: 30 }), []);
  const localBackups = useLiveQuery(() => getDb().backups.orderBy('createdAt').reverse().toArray(), []);

  useEffect(() => {
    void storageEstimate().then(setEstimate);
  }, [counts]);

  const persist = async () => {
    const ok = await requestPersistentStorage();
    await update('storage', { persistRequested: true });
    setEstimate(await storageEstimate());
    if (ok) notify.success('Armazenamento persistente concedido.', 'O navegador não apagará os dados do Mímir automaticamente.');
    else notify.warning('O navegador não concedeu armazenamento persistente.', 'Faça backups regulares. Instalar o Mímir como aplicativo costuma ajudar.');
  };

  const doBackup = async () => {
    setBusy(true);
    try {
      const tables = BACKUP_GROUPS.filter((g) => groups.includes(g.id)).flatMap((g) => g.tables);
      const backup = await createBackup(tables);
      const blob = backupToBlob(backup, settings.files.exportPretty);
      downloadBlob(blob, backupFilename(backup.kind === 'full' ? 'backup-completo' : 'backup-seletivo'));
      notify.success('Backup gerado.', `${formatBytes(blob.size)} · ${Object.keys(backup.tables).length} tabelas`);
    } catch (e) {
      notify.error('Falha ao gerar backup', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onRestoreFile = async (files: File[]) => {
    setBusy(true);
    try {
      const parsed = await parseBackup(await files[0]!.text());
      const analysis = await analyzeRestore(parsed.backup);
      setRestore({ parsed, analysis });
    } catch (e) {
      notify.error('Backup inválido', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const wipe = async () => {
    const ok = await confirm({
      title: 'Apagar todos os dados',
      message: (
        <>
          <p>Todos os pacotes, assuntos, configurações e demais dados do Mímir neste navegador serão apagados.</p>
          <p>
            <strong>Isto não pode ser desfeito.</strong> Gere um backup completo antes.
          </p>
        </>
      ),
      danger: true,
      confirmLabel: 'Apagar tudo',
      typeToConfirm: 'APAGAR',
    });
    if (!ok) return;
    const db = getDb();
    db.close();
    await db.delete();
    location.reload();
  };

  const used = estimate?.usage ?? 0;
  const quota = estimate?.quota ?? 0;

  return (
    <>
      <div className={s.group}>
        <h3>Armazenamento local</h3>
        <p className={uiStyles.muted}>Todos os dados ficam neste navegador (IndexedDB). Nada é enviado a servidores.</p>
        {estimate ? (
          <>
            <div className={s.meter} role="meter" aria-valuenow={used} aria-valuemin={0} aria-valuemax={quota} aria-label="Uso do armazenamento">
              <div className={s.meterFill} style={{ width: `${quota ? Math.min(100, (used / quota) * 100) : 0}%` }} />
            </div>
            <p className="tabular">
              {formatBytes(used)} usados de {formatBytes(quota)} disponíveis ·{' '}
              {estimate.persisted ? <Badge tone="valid">Persistente</Badge> : <Badge tone="warning">Não persistente</Badge>}
            </p>
          </>
        ) : (
          <p className={uiStyles.muted}>Estimativa indisponível neste navegador.</p>
        )}
        {!estimate?.persisted && (
          <Button size="sm" icon="lock" onClick={() => void persist()}>
            Solicitar armazenamento persistente
          </Button>
        )}
        {counts && (
          <details style={{ marginTop: 12 }}>
            <summary>Registros por tabela</summary>
            <table className={uiStyles.table}>
              <tbody>
                {DATA_TABLES.map((t) => (
                  <tr key={t}>
                    <td>{TABLE_LABEL[t]}</td>
                    <td className="tabular">{counts[t]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </div>

      <OrphanFiles />
      <div className={s.group}>
        <h3>Backup</h3>
        <p className={uiStyles.muted}>Gere um arquivo para guardar ou transferir para outro dispositivo. Selecione o que incluir:</p>
        {BACKUP_GROUPS.map((g) => (
          <Checkbox
            key={g.id}
            label={g.label}
            checked={groups.includes(g.id)}
            onChange={(e) => setGroups((cur) => (e.target.checked ? [...cur, g.id] : cur.filter((x) => x !== g.id)))}
          />
        ))}
        <Button variant="primary" icon="download" disabled={busy || !groups.length} onClick={() => void doBackup()}>
          {groups.length === BACKUP_GROUPS.length ? 'Gerar backup completo' : 'Gerar backup seletivo'}
        </Button>
      </div>

      <div className={s.group}>
        <h3>Restauração</h3>
        <p className={uiStyles.muted}>O arquivo é verificado e comparado com os dados atuais antes de qualquer gravação. Nada é sobrescrito sem sua escolha.</p>
        <FileDrop accept=".json,application/json" onFiles={(f) => void onRestoreFile(f)}>
          <strong>Selecione um backup do Mímir (.json)</strong>
        </FileDrop>
        <Checkbox
          label="Criar backup automático antes de restaurar"
          checked={settings.storage.backupBeforeRestore}
          onChange={(e) => void update('storage', { backupBeforeRestore: e.target.checked })}
        />
        {localBackups && localBackups.length > 0 && (
          <details>
            <summary>Backups automáticos guardados ({localBackups.length})</summary>
            <ul>
              {localBackups.map((b) => (
                <li key={b.id} className={uiStyles.row}>
                  <span>
                    {formatDateTime(b.createdAt)} · {formatBytes(b.size)} · {b.note}
                  </span>
                  {b.payload && (
                    <Button size="sm" variant="ghost" icon="download" onClick={() => downloadBlob(b.payload!, backupFilename('pre-restauracao'))}>
                      Baixar
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" icon="trash" onClick={() => void getDb().backups.delete(b.id)}>
                    Remover
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className={s.group}>
        <h3>Histórico de operações</h3>
        {history?.length ? (
          <table className={uiStyles.table}>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(h.at)}</td>
                  <td>
                    {h.summary} {h.undone && <Badge>desfeito</Badge>}
                  </td>
                  <td>
                    {h.undoable && !h.undone && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="history"
                        onClick={() =>
                          void undo(h.id)
                            .then(() => notify.success('Operação desfeita.'))
                            .catch((e: Error) => notify.warning('Não foi possível desfazer', e.message))
                        }
                      >
                        Desfazer
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className={uiStyles.muted}>Nenhuma operação registrada.</p>
        )}
      </div>

      <div className={s.group}>
        <h3>Privacidade</h3>
        <p className={uiStyles.muted}>O Mímir não possui contas, servidores, telemetria ou sincronização automática. Para transferir dados entre dispositivos, use backup e restauração.</p>
        <Button variant="danger" icon="trash" onClick={() => void wipe()}>
          Apagar todos os dados deste navegador
        </Button>
      </div>

      {restore && <RestoreDialog data={restore} onClose={() => setRestore(null)} safety={settings.storage.backupBeforeRestore} />}
    </>
  );
}

function RestoreDialog({ data, onClose, safety }: { data: { parsed: ParsedBackup; analysis: TableAnalysis[] }; onClose: () => void; safety: boolean }) {
  const { parsed, analysis } = data;
  const [selected, setSelected] = useState<DataTable[]>(analysis.map((a) => a.table));
  const [strategy, setStrategy] = useState<Partial<Record<DataTable, ConflictStrategy>>>({});
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const anyReplace = selected.some((t) => strategy[t] === 'replace' && (analysis.find((a) => a.table === t)?.conflicts ?? 0) > 0);

  const run = async () => {
    if (anyReplace) {
      const ok = await confirm({
        title: 'Substituir registros existentes?',
        message: 'Alguns registros atuais serão substituídos pelos do backup.' + (safety ? ' Um backup automático será criado antes.' : ''),
        danger: true,
        confirmLabel: 'Restaurar e substituir',
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const report = await restoreBackup(parsed.backup, { tables: selected, strategy, safetyBackup: safety });
      notify.success(
        'Restauração concluída.',
        `${report.inserted} inseridos · ${report.replaced} substituídos · ${report.duplicated} duplicados · ${report.skipped} mantidos`,
      );
      onClose();
    } catch (e) {
      notify.error('Falha na restauração', `${(e as Error).message}\nNenhuma alteração foi aplicada.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title="Restaurar backup"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="upload" disabled={busy || !selected.length} onClick={() => void run()}>
            Restaurar selecionados
          </Button>
        </>
      }
    >
      <p>
        Backup de {formatDateTime(parsed.backup.createdAt)} · versão {parsed.backup.appVersion} ·{' '}
        {parsed.integrity === 'ok' ? <Badge tone="valid">Integridade verificada</Badge> : <Badge tone="invalid">Integridade não confere</Badge>}
      </p>
      {parsed.warnings.map((w) => (
        <p key={w} className={uiStyles.error}>
          {w}
        </p>
      ))}
      <table className={uiStyles.table}>
        <thead>
          <tr>
            <th />
            <th>Dados</th>
            <th>Novos</th>
            <th>Idênticos</th>
            <th>Conflitos</th>
            <th>Em conflito</th>
          </tr>
        </thead>
        <tbody>
          {analysis.map((a) => (
            <tr key={a.table}>
              <td>
                <input
                  type="checkbox"
                  aria-label={`Restaurar ${TABLE_LABEL[a.table]}`}
                  checked={selected.includes(a.table)}
                  onChange={(e) => setSelected((cur) => (e.target.checked ? [...cur, a.table] : cur.filter((x) => x !== a.table)))}
                />
              </td>
              <td>{TABLE_LABEL[a.table]}</td>
              <td className="tabular">{a.new}</td>
              <td className="tabular">{a.identical}</td>
              <td className="tabular">{a.conflicts ? <Badge tone="warning">{a.conflicts}</Badge> : 0}</td>
              <td>
                {a.conflicts > 0 && (
                  <Select aria-label={`Estratégia para ${TABLE_LABEL[a.table]}`} value={strategy[a.table] ?? 'skip'} onChange={(e) => setStrategy({ ...strategy, [a.table]: e.target.value as ConflictStrategy })} style={{ minHeight: 30 }}>
                    <option value="skip">Manter os atuais</option>
                    <option value="replace">Substituir pelos do backup</option>
                    {a.allowKeepBoth && <option value="keepBoth">Manter ambos</option>}
                  </Select>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}

/** Arquivos guardados que nenhum documento, imagem ou mapa usa mais. */
function OrphanFiles() {
  const confirm = useConfirm();
  const [list, setList] = useState<Awaited<ReturnType<typeof findOrphanFiles>> | null>(null);
  const [busy, setBusy] = useState(false);
  const scan = async () => setList(await findOrphanFiles());
  const total = (list ?? []).reduce((n, f) => n + f.size, 0);
  const inHistory = (list ?? []).filter((f) => f.inHistory).length;
  const clean = async () => {
    if (!list?.length) return;
    const ok = await confirm({
      title: 'Limpar arquivos sem uso',
      message: (
        <p>
          {list.length} arquivo(s), {formatBytes(total)}, serão apagados de vez.
          {inHistory > 0 && ` ${inHistory} pertence(m) a itens excluídos que ainda podem ser restaurados pelo histórico — se restaurar, eles voltam sem a imagem/arquivo.`}{' '}
          Faça um backup antes se tiver dúvida.
        </p>
      ),
      confirmLabel: 'Apagar arquivos',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    const r = await deleteOrphanFiles(list.map((f) => f.id));
    setBusy(false);
    notify.success(`${r.count} arquivo(s) apagado(s), ${formatBytes(r.bytes)} liberados.`);
    await scan();
  };
  return (
    <div className={s.group}>
      <h3>Arquivos sem uso</h3>
      <p className={uiStyles.muted}>Arquivos guardados que nenhum documento, imagem ou mapa usa mais (por exemplo, de imagens excluídas).</p>
      <div className={uiStyles.row}>
        <Button size="sm" icon="search" disabled={busy} onClick={() => void scan()}>
          Procurar
        </Button>
        {list && list.length > 0 && (
          <Button size="sm" variant="danger" icon="trash" disabled={busy} onClick={() => void clean()}>
            Apagar {list.length} ({formatBytes(total)})
          </Button>
        )}
      </div>
      {list && !list.length && <p className={uiStyles.muted}>Nenhum arquivo sem uso.</p>}
      {list && list.length > 0 && (
        <ul className={uiStyles.muted}>
          {list.slice(0, 20).map((f) => (
            <li key={f.id}>
              {f.name} · {formatBytes(f.size)}
              {f.inHistory ? ' · restaurável pelo histórico' : ''}
            </li>
          ))}
          {list.length > 20 && <li>… e mais {list.length - 20}</li>}
        </ul>
      )}
    </div>
  );
}
