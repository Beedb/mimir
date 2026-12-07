/**
 * Backup e restauração (completos ou seletivos), com verificação de
 * integridade e análise de conflitos antes de qualquer gravação.
 * Nada é sobrescrito sem uma estratégia explícita escolhida pelo usuário.
 */
import { CURRENT_SCHEMA_VERSION, DATA_TABLES, getDb, type DataTable } from '@/core/database/db';
import type { BackupRecord, FileRecord } from '@/core/database/types';
import { events } from '@/core/events/eventBus';
import { canonicalJson, sha256Hex } from '@/shared/utilities/canonical';
import { createId, nowIso } from '@/shared/utilities/ids';
import { safeJsonParse } from '@/core/packages/validate';

export const BACKUP_FORMAT = 'mimir.backup';
export const BACKUP_FORMAT_VERSION = 1;
export const APP_VERSION = '0.1.0';

export const BACKUP_GROUPS: { id: string; label: string; tables: DataTable[] }[] = [
  { id: 'configuracoes', label: 'Configurações', tables: ['settings'] },
  { id: 'bibliotecas', label: 'Biblioteca de Regras e pacotes', tables: ['systems', 'packages', 'packageVersions', 'contents', 'favorites', 'recents'] },
  { id: 'documentos', label: 'Biblioteca Documental (documentos, versões, anotações e pastas)', tables: ['documents', 'documentVersions', 'documentTexts', 'annotations', 'folders'] },
  { id: 'personagens', label: 'Personagens e fichas', tables: ['characters', 'sheets'] },
  { id: 'campanhas', label: 'Campanhas, sessões, preparações, NPCs, combates e mapas', tables: ['campaigns', 'sessions', 'preparations', 'npcs', 'enemies', 'combats', 'maps'] },
  { id: 'mestre', label: 'Ferramentas do Mestre (listas aleatórias e resultados salvos)', tables: ['randomLists', 'generated'] },
  { id: 'imagens', label: 'Imagens e arquivos', tables: ['images', 'files'] },
  { id: 'historico', label: 'Histórico de operações', tables: ['history'] },
];

/** Tabelas cujas chaves são semânticas: "manter ambos" não se aplica. */
// Tabelas da Biblioteca Documental são relacionadas entre si por id: duplicar quebraria as ligações.
const SEMANTIC_KEY_TABLES = new Set<DataTable>(['settings', 'packages', 'packageVersions', 'contents', 'favorites', 'recents', 'systems', 'documents', 'documentVersions', 'documentTexts', 'folders', 'files']);

interface SerializedFile extends Omit<FileRecord, 'blob'> {
  data: string; // base64
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  schemaVersion: number;
  createdAt: string;
  kind: 'full' | 'selective';
  tables: Partial<Record<DataTable, unknown[]>>;
  checksum: string;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

function withDependencies(tables: DataTable[]): DataTable[] {
  const set = new Set(tables);
  if (set.has('documents') || set.has('documentVersions')) ['documents', 'documentVersions', 'documentTexts', 'folders', 'annotations'].forEach((t) => set.add(t as DataTable));
  if (set.has('documents') || set.has('images') || set.has('maps')) set.add('files');
  if (set.has('contents')) set.add('packages');
  if (set.has('packages')) set.add('contents');
  return DATA_TABLES.filter((t) => set.has(t));
}

export async function createBackup(tables: DataTable[] = [...DATA_TABLES]): Promise<BackupFile> {
  const db = getDb();
  const selected = withDependencies(tables);
  const out: BackupFile['tables'] = {};
  for (const t of selected) {
    const rows = await db.table(t).toArray();
    if (t === 'files') {
      out.files = await Promise.all(
        (rows as FileRecord[]).map(async ({ blob, ...rest }) => ({ ...rest, data: await blobToBase64(blob) }) satisfies SerializedFile),
      );
    } else out[t] = rows;
  }
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: nowIso(),
    kind: selected.length === DATA_TABLES.length ? 'full' : 'selective',
    tables: out,
    checksum: await sha256Hex(canonicalJson(out)),
  };
}

export function backupToBlob(backup: BackupFile, pretty = false): Blob {
  return new Blob([JSON.stringify(backup, null, pretty ? 2 : 0)], { type: 'application/json' });
}

export interface ParsedBackup {
  backup: BackupFile;
  integrity: 'ok' | 'mismatch';
  warnings: string[];
}

export async function parseBackup(text: string): Promise<ParsedBackup> {
  const raw = safeJsonParse(text, 1024 * 1024 * 1024) as Partial<BackupFile>;
  if (!raw || raw.format !== BACKUP_FORMAT) throw new Error('Arquivo não é um backup do Mímir.');
  if (typeof raw.formatVersion !== 'number' || raw.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error('Backup criado por uma versão mais nova do Mímir. Atualize o aplicativo.');
  }
  if (!raw.tables || typeof raw.tables !== 'object') throw new Error('Backup sem tabelas.');
  const warnings: string[] = [];
  for (const k of Object.keys(raw.tables)) {
    if (!(DATA_TABLES as readonly string[]).includes(k)) {
      warnings.push(`Tabela desconhecida ignorada: ${k}`);
      delete (raw.tables as Record<string, unknown>)[k];
    } else if (!Array.isArray((raw.tables as Record<string, unknown>)[k])) {
      throw new Error(`Tabela "${k}" malformada.`);
    }
  }
  if ((raw.schemaVersion ?? 0) > CURRENT_SCHEMA_VERSION) {
    warnings.push('O backup usa um esquema de banco mais novo. Alguns dados podem não ser reconhecidos.');
  }
  const checksum = await sha256Hex(canonicalJson(raw.tables));
  const integrity = checksum === raw.checksum ? 'ok' : 'mismatch';
  if (integrity === 'mismatch') warnings.push('A verificação de integridade falhou: o arquivo pode ter sido alterado ou corrompido.');
  return { backup: raw as BackupFile, integrity, warnings };
}

export interface TableAnalysis {
  table: DataTable;
  total: number;
  new: number;
  identical: number;
  conflicts: number;
  conflictIds: string[];
  allowKeepBoth: boolean;
}

function keyOf(table: DataTable, row: Record<string, unknown>): string {
  const pk = getDb().table(table).schema.primKey.keyPath as string;
  return String(row[pk]);
}

/** Compara o backup com o banco atual, sem gravar nada. */
export async function analyzeRestore(backup: BackupFile): Promise<TableAnalysis[]> {
  const db = getDb();
  const result: TableAnalysis[] = [];
  for (const [t, rows] of Object.entries(backup.tables) as [DataTable, Record<string, unknown>[]][]) {
    const a: TableAnalysis = { table: t, total: rows.length, new: 0, identical: 0, conflicts: 0, conflictIds: [], allowKeepBoth: !SEMANTIC_KEY_TABLES.has(t) };
    const keys = rows.map((r) => keyOf(t, r));
    const existing = await db.table(t).bulkGet(keys);
    rows.forEach((row, i) => {
      const cur = existing[i] as Record<string, unknown> | undefined;
      if (!cur) a.new++;
      else {
        const comparable = (r: Record<string, unknown>) => {
          const { blob: _b, data: _d, ...rest } = r;
          return canonicalJson(rest);
        };
        if (comparable(cur) === comparable(row)) a.identical++;
        else {
          a.conflicts++;
          if (a.conflictIds.length < 50) a.conflictIds.push(keys[i]!);
        }
      }
    });
    result.push(a);
  }
  return result;
}

export type ConflictStrategy = 'skip' | 'replace' | 'keepBoth';

export interface RestoreOptions {
  /** Tabelas a restaurar (padrão: todas do backup). */
  tables?: DataTable[];
  /** Estratégia para registros em conflito, por tabela. */
  strategy?: Partial<Record<DataTable, ConflictStrategy>>;
  /** Cria um backup automático antes de restaurar. */
  safetyBackup?: boolean;
}

export interface RestoreReport {
  inserted: number;
  replaced: number;
  duplicated: number;
  skipped: number;
  safetyBackupId?: string;
}

export async function restoreBackup(backup: BackupFile, opts: RestoreOptions = {}): Promise<RestoreReport> {
  const db = getDb();
  const tables = (opts.tables ?? (Object.keys(backup.tables) as DataTable[])).filter((t) => backup.tables[t]);
  const report: RestoreReport = { inserted: 0, replaced: 0, duplicated: 0, skipped: 0 };

  if (opts.safetyBackup) {
    const safety = await createBackup(tables);
    const blob = backupToBlob(safety);
    const rec: BackupRecord = {
      id: createId(),
      createdAt: nowIso(),
      kind: 'pre-restore',
      tables,
      size: blob.size,
      note: 'Backup automático antes de restauração',
      payload: blob,
    };
    await db.backups.put(rec);
    report.safetyBackupId = rec.id;
  }

  await db.transaction('rw', tables.map((t) => db.table(t)), async () => {
    for (const t of tables) {
      const strategy = opts.strategy?.[t] ?? 'skip';
      const rows = backup.tables[t] as Record<string, unknown>[];
      const table = db.table(t);
      for (const original of rows) {
        let row = original;
        if (t === 'files') {
          const { data, ...rest } = row as unknown as SerializedFile;
          row = { ...rest, blob: base64ToBlob(data, rest.type) } as unknown as Record<string, unknown>;
        }
        const key = keyOf(t, row);
        const cur = await table.get(key);
        if (!cur) {
          await table.put(row);
          report.inserted++;
        } else if (strategy === 'replace') {
          await table.put(row);
          report.replaced++;
        } else if (strategy === 'keepBoth' && !SEMANTIC_KEY_TABLES.has(t)) {
          const copy = { ...row, id: createId() } as Record<string, unknown>;
          if (typeof copy.name === 'string') copy.name = `${copy.name} (restaurado)`;
          if (typeof copy.title === 'string') copy.title = `${copy.title} (restaurado)`;
          await table.put(copy);
          report.duplicated++;
        } else report.skipped++;
      }
    }
  });
  events.emit('data:restored', { tables });
  events.emit('packages:changed', { reason: 'restore' });
  return report;
}

/** Download de um Blob no navegador. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function backupFilename(kind: string): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return `mimir-${kind}-${stamp}.json`;
}
