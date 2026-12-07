/**
 * Repositório da Biblioteca Documental: documentos, versões, pastas,
 * anotações, posição de leitura e índice de texto.
 *
 * Regras:
 * - Os arquivos originais são guardados intactos (tabela `files`, deduplicados por hash).
 * - Cada anotação pertence a uma versão específica.
 * - Um arquivo só é apagado quando nenhuma versão/imagem/mapa o referencia.
 */
import { getDb } from '@/core/database/db';
import type {
  AnnotationRecord,
  DocumentFormat,
  DocumentRecord,
  DocumentVersionRecord,
  FolderRecord,
  ReadingPosition,
} from '@/core/database/types';
import { storeFile } from '@/core/files/files';
import { deleteRecord, logOperation, saveRecord } from '@/core/history/history';
import { createId, normalizeSearch, nowIso } from '@/shared/utilities/ids';
import { sha256Hex } from '@/shared/utilities/canonical';
import { detectFormat, titleFromFileName } from './formats';
import { MAX_INDEX_CHARS, extractDocumentText } from './load';

export class DocumentError extends Error {}

export function documentSearchText(d: Pick<DocumentRecord, 'title' | 'tags' | 'description' | 'author' | 'fileName'>): string {
  return normalizeSearch([d.title, d.author, d.description, d.fileName, ...(d.tags ?? [])].filter(Boolean).join(' '));
}

// ---------- Pastas ----------

export async function createFolder(name: string, parentId: string | null, module: FolderRecord['module'] = 'documents'): Promise<FolderRecord> {
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new DocumentError('Informe um nome para a pasta.');
  return saveRecord<FolderRecord>('folders', { id: createId(), module, name: clean, parentId }, { module: 'documentos', action: 'criar-pasta', summary: `Pasta criada: ${clean}` });
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const f = await getDb().folders.get(id);
  if (!f) throw new DocumentError('Pasta não encontrada.');
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new DocumentError('Informe um nome para a pasta.');
  await saveRecord<FolderRecord>('folders', { ...f, name: clean }, { module: 'documentos', action: 'renomear-pasta', summary: `Pasta renomeada: ${f.name} → ${clean}` });
}

/** Move a pasta para outro pai (impede ciclos). */
export async function moveFolder(id: string, parentId: string | null): Promise<void> {
  const db = getDb();
  const f = await db.folders.get(id);
  if (!f) throw new DocumentError('Pasta não encontrada.');
  let cur = parentId;
  while (cur) {
    if (cur === id) throw new DocumentError('Não é possível mover uma pasta para dentro dela mesma.');
    cur = (await db.folders.get(cur))?.parentId ?? null;
  }
  await saveRecord<FolderRecord>('folders', { ...f, parentId }, { module: 'documentos', action: 'mover-pasta', summary: `Pasta movida: ${f.name}` });
}

/** Exclui a pasta; documentos e subpastas sobem para a pasta pai. */
export async function deleteFolder(id: string): Promise<void> {
  const db = getDb();
  const f = await db.folders.get(id);
  if (!f) return;
  await db.transaction('rw', [db.folders, db.documents, db.history], async () => {
    const now = nowIso();
    await db.documents.where('folderId').equals(id).modify((d) => {
      d.folderId = f.parentId;
      d.updatedAt = now;
      d.rev += 1;
    });
    await db.folders.where('parentId').equals(id).modify((c) => {
      c.parentId = f.parentId;
      c.updatedAt = now;
      c.rev += 1;
    });
    await deleteRecord('folders', id, { module: 'documentos', action: 'excluir-pasta', summary: `Pasta excluída: ${f.name}` });
  });
}

export async function folderPath(id: string | null): Promise<FolderRecord[]> {
  const db = getDb();
  const out: FolderRecord[] = [];
  let cur = id;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const f = await db.folders.get(cur);
    if (!f) break;
    out.unshift(f);
    cur = f.parentId;
  }
  return out;
}

/** Garante a existência de uma sequência de subpastas (por nome) e devolve a última. */
export async function ensureFolderPath(parentId: string | null, names: string[]): Promise<string | null> {
  const db = getDb();
  let cur = parentId;
  for (const raw of names) {
    const name = raw.trim().slice(0, 120);
    if (!name) continue;
    const siblings = await db.folders.where('[module+parentId]').equals(['documents', cur ?? '']).toArray();
    // parentId nulo não é indexável em chave composta: busca também por filtro.
    const pool = cur ? siblings : (await db.folders.where('module').equals('documents').toArray()).filter((f) => f.parentId === null);
    const found = pool.find((f) => f.name.toLowerCase() === name.toLowerCase());
    cur = found ? found.id : (await createFolder(name, cur)).id;
  }
  return cur;
}

// ---------- Arquivos ----------

export async function getFileBlob(fileId: string): Promise<Blob> {
  const f = await getDb().files.get(fileId);
  if (!f) throw new DocumentError('Arquivo original não encontrado no armazenamento.');
  return f.blob;
}

async function fileIsReferenced(fileId: string, ignoreVersionIds: string[] = []): Promise<boolean> {
  const db = getDb();
  const versions = await db.documentVersions.where('fileId').equals(fileId).toArray();
  if (versions.some((v) => !ignoreVersionIds.includes(v.id))) return true;
  if ((await db.images.where('fileId').equals(fileId).count()) > 0) return true;
  if ((await db.maps.where('fileId').equals(fileId).count()) > 0) return true;
  return false;
}

// ---------- Criação ----------

export interface NewVersionInput {
  blob: Blob;
  fileName: string;
  label?: string;
  note?: string;
}

async function createVersionRecord(documentId: string, input: NewVersionInput, format?: { format: DocumentFormat; mimeType: string }): Promise<DocumentVersionRecord> {
  const detected = format ?? (await detectFormat(input.blob, input.fileName));
  const typed = input.blob.type === detected.mimeType ? input.blob : new Blob([input.blob], { type: detected.mimeType });
  const { record: file } = await storeFile(typed, input.fileName);
  return {
    id: createId(),
    documentId,
    fileId: file.id,
    label: input.label?.trim() || 'Original',
    note: input.note?.trim() || undefined,
    format: detected.format,
    fileName: input.fileName,
    mimeType: detected.mimeType,
    size: input.blob.size,
    hash: file.hash,
    createdAt: nowIso(),
  };
}

export interface NewDocumentInput extends NewVersionInput {
  title?: string;
  folderId?: string | null;
  tags?: string[];
  description?: string;
  author?: string;
}

export async function createDocument(input: NewDocumentInput): Promise<DocumentRecord> {
  const db = getDb();
  const id = createId();
  const version = await createVersionRecord(id, input);
  const now = nowIso();
  const doc: DocumentRecord = {
    id,
    title: (input.title?.trim() || titleFromFileName(input.fileName)).slice(0, 300),
    format: version.format,
    folderId: input.folderId ?? null,
    tags: input.tags ?? [],
    description: input.description,
    author: input.author,
    primaryVersionId: version.id,
    hash: version.hash,
    size: version.size,
    fileName: version.fileName,
    versionCount: 1,
    searchText: '',
    createdAt: now,
    updatedAt: now,
    rev: 1,
  };
  doc.searchText = documentSearchText(doc);
  await db.transaction('rw', [db.documents, db.documentVersions], async () => {
    await db.documentVersions.put(version);
    await db.documents.put(doc);
  });
  scheduleIndex(version.id);
  return doc;
}

export async function addVersion(documentId: string, input: NewVersionInput, makePrimary = true): Promise<DocumentVersionRecord> {
  const db = getDb();
  const doc = await db.documents.get(documentId);
  if (!doc) throw new DocumentError('Documento não encontrado.');
  const count = await db.documentVersions.where('documentId').equals(documentId).count();
  const version = await createVersionRecord(documentId, { ...input, label: input.label || `Versão ${count + 1}` });
  await db.transaction('rw', [db.documents, db.documentVersions, db.history], async () => {
    await db.documentVersions.put(version);
    await db.documents.update(documentId, {
      versionCount: count + 1,
      updatedAt: nowIso(),
      rev: doc.rev + 1,
      ...(makePrimary ? { primaryVersionId: version.id, hash: version.hash, size: version.size, fileName: version.fileName, format: version.format } : {}),
    });
    await logOperation({ module: 'documentos', action: 'nova-versao', summary: `Nova versão de "${doc.title}": ${version.label}`, entityType: 'documents', entityId: documentId });
  });
  scheduleIndex(version.id);
  return version;
}

export async function setPrimaryVersion(documentId: string, versionId: string): Promise<void> {
  const db = getDb();
  const [doc, v] = await Promise.all([db.documents.get(documentId), db.documentVersions.get(versionId)]);
  if (!doc || !v || v.documentId !== documentId) throw new DocumentError('Versão não encontrada.');
  await db.documents.update(documentId, { primaryVersionId: v.id, hash: v.hash, size: v.size, fileName: v.fileName, format: v.format, updatedAt: nowIso(), rev: doc.rev + 1 });
  await logOperation({ module: 'documentos', action: 'versao-principal', summary: `"${doc.title}": versão principal agora é ${v.label}`, entityType: 'documents', entityId: documentId });
}

export async function updateVersionInfo(versionId: string, patch: { label?: string; note?: string }): Promise<void> {
  const db = getDb();
  const v = await db.documentVersions.get(versionId);
  if (!v) throw new DocumentError('Versão não encontrada.');
  await db.documentVersions.update(versionId, { label: patch.label?.trim() || v.label, note: patch.note?.trim() || undefined });
}

/** Exclui uma versão (e suas anotações). A última versão não pode ser excluída. */
export async function deleteVersion(versionId: string): Promise<void> {
  const db = getDb();
  const v = await db.documentVersions.get(versionId);
  if (!v) return;
  const doc = await db.documents.get(v.documentId);
  if (!doc) return;
  const others = (await db.documentVersions.where('documentId').equals(doc.id).toArray()).filter((x) => x.id !== versionId);
  if (!others.length) throw new DocumentError('O documento precisa de pelo menos uma versão.');
  const removeFile = !(await fileIsReferenced(v.fileId, [versionId]));
  await db.transaction('rw', [db.documents, db.documentVersions, db.documentTexts, db.annotations, db.files, db.history], async () => {
    await db.documentVersions.delete(versionId);
    await db.documentTexts.delete(versionId);
    await db.annotations.where('[targetType+targetId]').equals(['documentVersion', versionId]).delete();
    if (removeFile) await db.files.delete(v.fileId);
    const patch: Partial<DocumentRecord> = { versionCount: others.length, updatedAt: nowIso(), rev: doc.rev + 1 };
    if (doc.primaryVersionId === versionId) {
      const next = others.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]!;
      Object.assign(patch, { primaryVersionId: next.id, hash: next.hash, size: next.size, fileName: next.fileName, format: next.format });
    }
    if (doc.positions?.[versionId]) {
      const positions = { ...doc.positions };
      delete positions[versionId];
      patch.positions = positions;
    }
    await db.documents.update(doc.id, patch);
    await logOperation({ module: 'documentos', action: 'excluir-versao', summary: `"${doc.title}": versão excluída (${v.label})`, entityType: 'documents', entityId: doc.id });
  });
}

/** Substitui o conteúdo do documento: o novo arquivo vira a única versão. */
export async function replaceDocumentContent(documentId: string, input: NewVersionInput): Promise<void> {
  const db = getDb();
  const oldVersions = await db.documentVersions.where('documentId').equals(documentId).toArray();
  const v = await addVersion(documentId, { ...input, label: input.label || 'Original' }, true);
  for (const old of oldVersions) await deleteVersion(old.id);
  await db.documentVersions.update(v.id, { label: input.label || 'Original' });
}

// ---------- Edição e exclusão ----------

export async function updateDocument(id: string, patch: Partial<Pick<DocumentRecord, 'title' | 'tags' | 'description' | 'author' | 'folderId'>>): Promise<void> {
  const db = getDb();
  const doc = await db.documents.get(id);
  if (!doc) throw new DocumentError('Documento não encontrado.');
  const next: DocumentRecord = {
    ...doc,
    ...patch,
    title: (patch.title ?? doc.title).trim().slice(0, 300) || doc.title,
    tags: [...new Set((patch.tags ?? doc.tags).map((t) => t.trim()).filter(Boolean))].slice(0, 30),
  };
  next.searchText = documentSearchText(next);
  await saveRecord<DocumentRecord>('documents', next, { module: 'documentos', action: 'editar', summary: `Documento editado: ${next.title}` });
}

export async function moveDocuments(ids: string[], folderId: string | null): Promise<void> {
  const db = getDb();
  const now = nowIso();
  await db.transaction('rw', db.documents, db.history, async () => {
    await db.documents.where('id').anyOf(ids).modify((d) => {
      d.folderId = folderId;
      d.updatedAt = now;
      d.rev += 1;
    });
    await logOperation({ module: 'documentos', action: 'mover', summary: `${ids.length} documento(s) movido(s)` });
  });
}

export async function deleteDocuments(ids: string[]): Promise<void> {
  const db = getDb();
  const versions = await db.documentVersions.where('documentId').anyOf(ids).toArray();
  const versionIds = versions.map((v) => v.id);
  const filesToRemove: string[] = [];
  for (const fileId of new Set(versions.map((v) => v.fileId))) {
    if (!(await fileIsReferenced(fileId, versionIds))) filesToRemove.push(fileId);
  }
  const titles = (await db.documents.bulkGet(ids)).filter(Boolean).map((d) => d!.title);
  await db.transaction('rw', [db.documents, db.documentVersions, db.documentTexts, db.annotations, db.files, db.favorites, db.recents, db.history], async () => {
    await db.documentVersions.bulkDelete(versionIds);
    await db.documentTexts.bulkDelete(versionIds);
    await db.annotations.where('documentId').anyOf(ids).delete();
    await db.files.bulkDelete(filesToRemove);
    await db.documents.bulkDelete(ids);
    await db.favorites.bulkDelete(ids.map((id) => `document:${id}`));
    await db.recents.bulkDelete(ids.map((id) => `document:${id}`));
    await logOperation({ module: 'documentos', action: 'excluir', summary: titles.length === 1 ? `Documento excluído: ${titles[0]}` : `${titles.length} documentos excluídos` });
  });
}

// ---------- Leitura ----------

export async function markOpened(documentId: string): Promise<void> {
  const db = getDb();
  const doc = await db.documents.get(documentId);
  if (!doc) return;
  const now = nowIso();
  await db.documents.update(documentId, { lastOpenedAt: now });
  await db.recents.put({ id: `document:${documentId}`, kind: 'document', targetId: documentId, label: doc.title, at: now });
}

export async function saveReadingPosition(documentId: string, versionId: string, position: Omit<ReadingPosition, 'at'>): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.documents, async () => {
    const doc = await db.documents.get(documentId);
    if (!doc) return;
    await db.documents.update(documentId, { positions: { ...doc.positions, [versionId]: { ...position, at: nowIso() } } });
  });
}

// ---------- Anotações ----------

export type AnnotationInput = Pick<AnnotationRecord, 'kind' | 'locator'> & Partial<Pick<AnnotationRecord, 'quote' | 'occurrence' | 'comment' | 'color'>>;

export async function addAnnotation(versionId: string, input: AnnotationInput): Promise<AnnotationRecord> {
  const v = await getDb().documentVersions.get(versionId);
  if (!v) throw new DocumentError('Versão não encontrada.');
  return saveRecord<AnnotationRecord>(
    'annotations',
    { id: createId(), targetType: 'documentVersion', targetId: versionId, documentId: v.documentId, ...input, comment: input.comment?.slice(0, 20_000), quote: input.quote?.slice(0, 5_000) },
    { module: 'documentos', action: 'anotar', summary: input.kind === 'bookmark' ? 'Marcador adicionado' : input.kind === 'highlight' ? 'Destaque adicionado' : 'Anotação adicionada' },
  );
}

/** Restaura anotações em lote (importação de biblioteca exportada), sem entradas de histórico individuais. */
export async function importAnnotations(versionId: string, items: AnnotationInput[]): Promise<void> {
  if (!items.length) return;
  const db = getDb();
  const v = await db.documentVersions.get(versionId);
  if (!v) throw new DocumentError('Versão não encontrada.');
  const now = nowIso();
  await db.annotations.bulkPut(
    items.map((a) => ({ ...a, id: createId(), targetType: 'documentVersion' as const, targetId: versionId, documentId: v.documentId, createdAt: now, updatedAt: now, rev: 1 })),
  );
}

export async function updateAnnotation(id: string, patch: Partial<Pick<AnnotationRecord, 'comment' | 'color'>>): Promise<void> {
  const a = await getDb().annotations.get(id);
  if (!a) throw new DocumentError('Anotação não encontrada.');
  await saveRecord<AnnotationRecord>('annotations', { ...a, ...patch, comment: patch.comment?.slice(0, 20_000) ?? a.comment }, { module: 'documentos', action: 'editar-anotacao', summary: 'Anotação editada' });
}

export async function deleteAnnotation(id: string): Promise<void> {
  await deleteRecord('annotations', id, { module: 'documentos', action: 'excluir-anotacao', summary: 'Anotação excluída' });
}

// ---------- Índice de texto ----------

const queue: string[] = [];
let running = false;
const listeners = new Set<(pending: number) => void>();

export function onIndexProgress(fn: (pending: number) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emitProgress() {
  listeners.forEach((fn) => fn(queue.length + (running ? 1 : 0)));
}

/** Agenda a extração de texto de uma versão (em segundo plano, uma por vez). */
export function scheduleIndex(versionId: string) {
  if (typeof window === 'undefined' || queue.includes(versionId)) return;
  queue.push(versionId);
  emitProgress();
  void runQueue();
}

async function runQueue() {
  if (running) return;
  running = true;
  while (queue.length) {
    const id = queue.shift()!;
    emitProgress();
    try {
      await indexVersion(id);
    } catch (e) {
      console.warn('[Mímir] Falha ao indexar documento', id, e);
    }
  }
  running = false;
  emitProgress();
}

export async function indexVersion(versionId: string): Promise<void> {
  const db = getDb();
  const v = await db.documentVersions.get(versionId);
  if (!v) return;
  const blob = await getFileBlob(v.fileId);
  let parts: string[] = [];
  let pageCount: number | undefined;
  let truncated = false;
  try {
    const r = await extractDocumentText(v.format, blob);
    parts = r.parts;
    pageCount = r.pageCount;
    const doc = await db.documents.get(v.documentId);
    if (doc && !doc.author && r.author) await db.documents.update(doc.id, { author: r.author.slice(0, 300), searchText: documentSearchText({ ...doc, author: r.author }) });
  } catch (e) {
    console.warn('[Mímir] Não foi possível extrair texto', e);
  }
  let total = 0;
  parts = parts.map((p) => {
    if (total >= MAX_INDEX_CHARS) {
      truncated = true;
      return '';
    }
    const room = MAX_INDEX_CHARS - total;
    total += Math.min(p.length, room);
    if (p.length > room) truncated = true;
    return p.slice(0, room);
  });
  await db.transaction('rw', db.documentTexts, db.documentVersions, async () => {
    if (!(await db.documentVersions.get(versionId))) return;
    await db.documentTexts.put({ id: versionId, documentId: v.documentId, parts, normalized: normalizeSearch(parts.join('\n')), truncated, extractedAt: nowIso() });
    if (pageCount) await db.documentVersions.update(versionId, { pageCount });
  });
}

/** Indexa versões que ainda não têm texto extraído (ex.: após restaurar um backup). */
export async function indexMissing(): Promise<number> {
  const db = getDb();
  const [versions, texts] = await Promise.all([db.documentVersions.toArray(), db.documentTexts.toCollection().primaryKeys()]);
  const have = new Set(texts as string[]);
  const missing = versions.filter((v) => !have.has(v.id) && v.format !== 'image' && v.format !== 'svg');
  missing.forEach((v) => scheduleIndex(v.id));
  return missing.length;
}

/** Ids dos documentos cujo texto (de qualquer versão) contém a consulta. */
export async function searchDocumentContent(query: string): Promise<Set<string>> {
  const q = normalizeSearch(query.trim());
  const out = new Set<string>();
  if (q.length < 2) return out;
  await getDb().documentTexts.each((t) => {
    if (t.normalized.includes(q)) out.add(t.documentId);
  });
  return out;
}

export async function hashBlob(blob: Blob): Promise<string> {
  return sha256Hex(blob);
}
