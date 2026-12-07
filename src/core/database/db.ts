/**
 * Banco de dados local (IndexedDB via Dexie).
 *
 * Regras de migração:
 * - Nunca altere uma versão já publicada em `SCHEMA_VERSIONS`.
 * - Para mudar o esquema, acrescente uma nova versão com `stores` e, se
 *   necessário, `upgrade` — os dados existentes são preservados.
 * - Documente cada versão em docs/banco-de-dados.md.
 */
import Dexie, { type EntityTable, type Transaction } from 'dexie';
import type {
  AnnotationRecord,
  BackupRecord,
  ContentRecord,
  DocumentRecord,
  DocumentTextRecord,
  DocumentVersionRecord,
  FolderRecord,
  FavoriteRecord,
  FileRecord,
  GenericRecord,
  HistoryRecord,
  MetaRecord,
  PackageRecord,
  PackageVersionRecord,
  RecentRecord,
  SettingsRecord,
} from './types';

export const DB_NAME = 'mimir';

interface SchemaVersion {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void> | void;
  description: string;
}

export const SCHEMA_VERSIONS: SchemaVersion[] = [
  {
    version: 1,
    description: 'Esquema inicial: núcleo, pacotes, conteúdos e tabelas dos módulos.',
    stores: {
      meta: 'key',
      settings: 'id',
      history: 'id, at, seq, module, entityType, entityId, [entityType+entityId]',
      backups: 'id, createdAt, kind',
      files: 'id, hash, type, createdAt',
      favorites: 'id, kind, targetId, createdAt',
      recents: 'id, kind, targetId, at',

      systems: 'id, updatedAt',
      packages: 'id, system, origin, enabled, extends, updatedAt',
      packageVersions: 'id, packageId, version, installedAt',
      contents: 'uid, packageId, system, type, category, [system+category], origin, overrides, title, updatedAt',

      characters: 'id, system, campaignId, name, updatedAt',
      sheets: 'id, characterId, system, updatedAt',
      campaigns: 'id, system, name, updatedAt',
      sessions: 'id, campaignId, date, updatedAt',
      documents: 'id, folderId, format, hash, title, updatedAt',
      annotations: 'id, targetType, targetId, [targetType+targetId], updatedAt',
      npcs: 'id, system, campaignId, name, updatedAt',
      enemies: 'id, system, name, updatedAt',
      images: 'id, fileId, folderId, hash, *tags, updatedAt',
      maps: 'id, campaignId, fileId, updatedAt',
      combats: 'id, campaignId, status, updatedAt',
    },
  },
  {
    version: 2,
    description: 'Biblioteca Documental: versões, textos extraídos, pastas e anotações por documento.',
    stores: {
      documents: 'id, folderId, format, hash, title, updatedAt, lastOpenedAt',
      documentVersions: 'id, documentId, fileId, hash, createdAt',
      documentTexts: 'id, documentId',
      annotations: 'id, targetType, targetId, [targetType+targetId], documentId, kind, updatedAt',
      folders: 'id, module, parentId, [module+parentId], name',
    },
  },
  {
    version: 3,
    description: 'Campanhas e ferramentas do mestre: preparações, listas aleatórias e resultados salvos; NPCs por tipo.',
    stores: {
      campaigns: 'id, system, name, status, updatedAt',
      npcs: 'id, system, campaignId, kind, name, updatedAt',
      preparations: 'id, campaignId, sessionId, updatedAt',
      randomLists: 'id, kind, system, name, updatedAt',
      generated: 'id, kind, campaignId, createdAt',
    },
  },
];

export const CURRENT_SCHEMA_VERSION = SCHEMA_VERSIONS[SCHEMA_VERSIONS.length - 1]!.version;

/** Tabelas que entram em backups (todas as de dados do usuário). */
export const DATA_TABLES = [
  'settings',
  'history',
  'files',
  'favorites',
  'recents',
  'systems',
  'packages',
  'packageVersions',
  'contents',
  'characters',
  'sheets',
  'campaigns',
  'sessions',
  'documents',
  'documentVersions',
  'documentTexts',
  'annotations',
  'folders',
  'npcs',
  'enemies',
  'images',
  'maps',
  'combats',
  'preparations',
  'randomLists',
  'generated',
] as const;
export type DataTable = (typeof DATA_TABLES)[number];

export class MimirDatabase extends Dexie {
  meta!: EntityTable<MetaRecord, 'key'>;
  settings!: EntityTable<SettingsRecord, 'id'>;
  history!: EntityTable<HistoryRecord, 'id'>;
  backups!: EntityTable<BackupRecord, 'id'>;
  files!: EntityTable<FileRecord, 'id'>;
  favorites!: EntityTable<FavoriteRecord, 'id'>;
  recents!: EntityTable<RecentRecord, 'id'>;
  systems!: EntityTable<GenericRecord, 'id'>;
  packages!: EntityTable<PackageRecord, 'id'>;
  packageVersions!: EntityTable<PackageVersionRecord, 'id'>;
  contents!: EntityTable<ContentRecord, 'uid'>;
  characters!: EntityTable<GenericRecord, 'id'>;
  sheets!: EntityTable<GenericRecord, 'id'>;
  campaigns!: EntityTable<GenericRecord, 'id'>;
  sessions!: EntityTable<GenericRecord, 'id'>;
  documents!: EntityTable<DocumentRecord, 'id'>;
  documentVersions!: EntityTable<DocumentVersionRecord, 'id'>;
  documentTexts!: EntityTable<DocumentTextRecord, 'id'>;
  annotations!: EntityTable<AnnotationRecord, 'id'>;
  folders!: EntityTable<FolderRecord, 'id'>;
  npcs!: EntityTable<GenericRecord, 'id'>;
  enemies!: EntityTable<GenericRecord, 'id'>;
  images!: EntityTable<GenericRecord, 'id'>;
  maps!: EntityTable<GenericRecord, 'id'>;
  combats!: EntityTable<GenericRecord, 'id'>;
  preparations!: EntityTable<GenericRecord, 'id'>;
  randomLists!: EntityTable<GenericRecord, 'id'>;
  generated!: EntityTable<GenericRecord, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    for (const v of SCHEMA_VERSIONS) {
      const def = this.version(v.version).stores(v.stores);
      if (v.upgrade) def.upgrade(v.upgrade);
    }
    this.on('populate', (tx) => {
      void tx.table('meta').put({ key: 'createdAt', value: new Date().toISOString() });
    });
  }
}

let instance: MimirDatabase | null = null;

export function getDb(): MimirDatabase {
  instance ??= new MimirDatabase();
  return instance;
}

/** Usado em testes para isolar bancos. */
export function setDb(db: MimirDatabase | null) {
  instance = db;
}

/** Solicita armazenamento persistente (evita limpeza automática pelo navegador). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function storageEstimate(): Promise<{ usage: number; quota: number; persisted: boolean } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  const est = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: est.usage ?? 0, quota: est.quota ?? 0, persisted };
}
