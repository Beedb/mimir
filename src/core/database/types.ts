/**
 * Tipos dos registros persistidos no IndexedDB.
 * Todo registro possui id único; registros editáveis possuem `rev` (revisão)
 * para controle de concorrência, histórico e desfazer com dependências.
 */
import type { ContentOrigin, Entry, MimirPackage } from '@/core/packages/schema';

export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Revisão incrementada a cada gravação. */
  rev: number;
}

export interface SettingsRecord {
  id: string; // nome da seção
  values: Record<string, unknown>;
  updatedAt: string;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

/** Cabeçalho do pacote instalado (sem os assuntos, que ficam em `contents`). */
export interface PackageRecord extends BaseRecord {
  name: string;
  system: string;
  version: string;
  origin: ContentOrigin;
  enabled: boolean;
  extends?: string;
  /** Pacote completo menos `entries`. */
  manifest: Omit<MimirPackage, 'entries'>;
  /** SHA-256 do pacote canônico, para integridade. */
  hash: string;
  entryCount: number;
  installedFrom: 'import' | 'created' | 'duplicate' | 'combined' | 'extension' | 'restore';
  /**
   * Pacote em autoria no Mímir: editável mesmo quando marcado como oficial
   * (ex.: transcrição de um livro). Pacotes oficiais importados nunca estão em autoria.
   */
  authoring?: boolean;
}

export interface PackageVersionRecord {
  id: string;
  packageId: string;
  version: string;
  installedAt: string;
  hash: string;
  note?: string;
  snapshot: MimirPackage;
}

/** Assunto (unidade principal de consulta). */
export interface ContentRecord {
  /** `${packageId}:${entryId}` */
  uid: string;
  packageId: string;
  entryId: string;
  system: string;
  type: string;
  category: string;
  title: string;
  origin: ContentOrigin;
  overrides?: string;
  /** Texto normalizado para busca. */
  searchText: string;
  /** Posição do assunto dentro do pacote (ordem original). */
  position: number;
  data: Entry;
  /** Alterado localmente após a importação (preservado em atualizações). */
  locallyModified: boolean;
  updatedAt: string;
}

export interface FavoriteRecord {
  id: string; // `${kind}:${targetId}`
  kind: string;
  targetId: string;
  label: string;
  createdAt: string;
}

export interface RecentRecord {
  id: string; // `${kind}:${targetId}`
  kind: string;
  targetId: string;
  label: string;
  at: string;
}

export interface HistoryRecord {
  id: string;
  at: string;
  /** Sequência monotônica para ordenação estável. */
  seq: number;
  module: string;
  action: string;
  summary: string;
  entityType?: string;
  entityId?: string;
  /** Estado anterior/posterior para desfazer (quando aplicável). */
  table?: string;
  before?: unknown;
  after?: unknown;
  undone?: boolean;
  undoable?: boolean;
  /** Dados extras para exibição (ex.: detalhes de uma rolagem). */
  data?: unknown;
}

export interface FileRecord {
  id: string;
  hash: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  createdAt: string;
}

export interface BackupRecord {
  id: string;
  createdAt: string;
  kind: 'full' | 'selective' | 'pre-restore';
  tables: string[];
  size: number;
  note?: string;
  /** Conteúdo do backup (para backups automáticos guardados localmente). */
  payload?: Blob;
}

/** Registros genéricos dos módulos ainda em fases futuras: estrutura mínima e extensível. */
export interface GenericRecord extends BaseRecord {
  [key: string]: unknown;
}

// ---------- Biblioteca Documental ----------

export type DocumentFormat = 'pdf' | 'markdown' | 'txt' | 'docx' | 'odt' | 'epub' | 'image' | 'svg' | 'json' | 'zip';

/** Localização dentro de um documento (página do PDF ou capítulo + rolagem dos leitores de texto). */
export interface Locator {
  page?: number;
  chapter?: number;
  /** Fração de rolagem (0–1) dentro da página/capítulo. */
  scroll?: number;
}

export interface ReadingPosition {
  locator: Locator;
  at: string;
  /** Progresso total estimado (0–1). */
  progress?: number;
}

export interface DocumentRecord extends BaseRecord {
  title: string;
  format: DocumentFormat;
  folderId: string | null;
  tags: string[];
  description?: string;
  author?: string;
  /** Versão exibida por padrão. */
  primaryVersionId: string;
  /** Hash e tamanho da versão principal (detecção de duplicatas). */
  hash: string;
  size: number;
  fileName: string;
  versionCount: number;
  /** Texto normalizado de título, tags, autor e descrição. */
  searchText: string;
  lastOpenedAt?: string;
  /** Última posição de leitura por versão. */
  positions?: Record<string, ReadingPosition>;
}

export interface DocumentVersionRecord {
  id: string;
  documentId: string;
  fileId: string;
  label: string;
  note?: string;
  format: DocumentFormat;
  fileName: string;
  mimeType: string;
  size: number;
  hash: string;
  createdAt: string;
  /** Número de páginas/capítulos, quando conhecido. */
  pageCount?: number;
}

/** Texto extraído de uma versão (índice de busca e comparação). */
export interface DocumentTextRecord {
  id: string; // id da versão
  documentId: string;
  /** Texto por página/capítulo. */
  parts: string[];
  /** Texto completo normalizado (minúsculas, sem acentos) para busca. */
  normalized: string;
  truncated: boolean;
  extractedAt: string;
}

export type AnnotationKind = 'note' | 'highlight' | 'bookmark';
export type AnnotationColor = 'gold' | 'red' | 'green' | 'blue';

export interface AnnotationRecord extends BaseRecord {
  /** 'documentVersion': anotação ligada a uma versão específica de documento. */
  targetType: 'documentVersion';
  targetId: string;
  documentId: string;
  kind: AnnotationKind;
  locator: Locator;
  /** Trecho destacado. */
  quote?: string;
  /** Qual ocorrência do trecho na página/capítulo (0 = primeira). */
  occurrence?: number;
  comment?: string;
  color?: AnnotationColor;
}

export interface FolderRecord extends BaseRecord {
  module: 'documents' | 'images';
  name: string;
  parentId: string | null;
}
