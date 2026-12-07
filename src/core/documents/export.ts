/**
 * Exportação da Biblioteca Documental: arquivo original, texto, Markdown,
 * JSON (metadados + anotações) e ZIP organizado por pastas, com manifesto
 * que permite reimportar tudo (versões e anotações) em outro navegador.
 */
import { getDb } from '@/core/database/db';
import type { DocumentRecord, DocumentVersionRecord } from '@/core/database/types';
import { APP_VERSION } from '@/core/import-export/backup';
import { nowIso } from '@/shared/utilities/ids';
import { htmlToMarkdown } from './convert/htmlToMarkdown';
import { FORMATS } from './formats';
import { LIBRARY_MANIFEST, type LibraryManifest } from './importer';
import { extractDocumentText, isFlowFormat, loadFlowDocument } from './load';
import { folderPath, getFileBlob } from './repository';
import { createZip } from './zip';

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || 'documento';
}

export async function versionText(v: DocumentVersionRecord): Promise<string[]> {
  const cached = await getDb().documentTexts.get(v.id);
  if (cached && !cached.truncated) return cached.parts;
  return (await extractDocumentText(v.format, await getFileBlob(v.fileId))).parts;
}

export async function exportOriginal(v: DocumentVersionRecord): Promise<{ blob: Blob; name: string }> {
  return { blob: await getFileBlob(v.fileId), name: safeFileName(v.fileName) };
}

export async function exportPlainText(doc: DocumentRecord, v: DocumentVersionRecord): Promise<{ blob: Blob; name: string }> {
  const parts = await versionText(v);
  const sep = v.format === 'pdf' ? (i: number) => `\n\n— Página ${i + 1} —\n\n` : () => '\n\n';
  const text = parts.map((p, i) => (i ? sep(i) : '') + p).join('');
  return { blob: new Blob([text], { type: 'text/plain;charset=utf-8' }), name: `${safeFileName(doc.title)}.txt` };
}

export function canExportMarkdown(format: DocumentRecord['format']): boolean {
  return isFlowFormat(format) && format !== 'json';
}

export async function exportMarkdown(doc: DocumentRecord, v: DocumentVersionRecord): Promise<{ blob: Blob; name: string }> {
  const blob = await getFileBlob(v.fileId);
  let md: string;
  if (v.format === 'markdown') md = await blob.text();
  else if (v.format === 'txt') md = await blob.text();
  else {
    const flow = await loadFlowDocument(v.format, blob, doc.title);
    try {
      md = flow.chapters.map((c) => htmlToMarkdown(c.html)).join('\n\n---\n\n');
    } finally {
      flow.dispose?.();
    }
  }
  return { blob: new Blob([md], { type: 'text/markdown;charset=utf-8' }), name: `${safeFileName(doc.title)}.md` };
}

async function documentJson(doc: DocumentRecord) {
  const db = getDb();
  const versions = await db.documentVersions.where('documentId').equals(doc.id).sortBy('createdAt');
  const annotations = await db.annotations.where('documentId').equals(doc.id).toArray();
  const folder = (await folderPath(doc.folderId)).map((f) => f.name);
  return { doc, versions, annotations, folder };
}

/** Metadados, versões e anotações do documento (sem os arquivos). */
export async function exportDocumentJson(doc: DocumentRecord): Promise<{ blob: Blob; name: string }> {
  const { versions, annotations, folder } = await documentJson(doc);
  const out = {
    format: 'mimir.document-info',
    formatVersion: 1,
    exportedAt: nowIso(),
    appVersion: APP_VERSION,
    title: doc.title,
    author: doc.author,
    description: doc.description,
    tags: doc.tags,
    folder,
    format_: FORMATS[doc.format].label,
    versions: versions.map((v) => ({
      label: v.label,
      note: v.note,
      fileName: v.fileName,
      size: v.size,
      sha256: v.hash,
      createdAt: v.createdAt,
      primary: v.id === doc.primaryVersionId,
      annotations: annotations
        .filter((a) => a.targetId === v.id)
        .map((a) => ({ kind: a.kind, locator: a.locator, quote: a.quote, occurrence: a.occurrence, comment: a.comment, color: a.color, createdAt: a.createdAt })),
    })),
  };
  return { blob: new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), name: `${safeFileName(doc.title)}.json` };
}

/**
 * ZIP organizado: pastas da biblioteca → documento → arquivos de cada versão,
 * mais o manifesto mimir-biblioteca.json para reimportação completa.
 */
export async function exportLibraryZip(docIds: string[], onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const db = getDb();
  const docs = (await db.documents.bulkGet(docIds)).filter((d): d is DocumentRecord => !!d);
  const files: { path: string; data: Uint8Array | string }[] = [];
  const manifest: LibraryManifest = { format: 'mimir.documents', formatVersion: 1, documents: [] };
  let done = 0;
  const usedDirs = new Set<string>();
  for (const doc of docs) {
    const { versions, annotations, folder } = await documentJson(doc);
    const baseDir = [...folder.map(safeFileName), safeFileName(doc.title)].join('/');
    let dir = baseDir;
    for (let i = 2; usedDirs.has(dir.toLowerCase()); i++) dir = `${baseDir} (${i})`;
    usedDirs.add(dir.toLowerCase());
    const usedFiles = new Set<string>();
    const entry: LibraryManifest['documents'][number] = { title: doc.title, folder, tags: doc.tags, description: doc.description, author: doc.author, versions: [] };
    for (const v of versions) {
      const multi = versions.length > 1;
      const basePath = `${dir}/${multi ? `${safeFileName(v.label)} - ` : ''}${safeFileName(v.fileName)}`;
      let path = basePath;
      for (let i = 2; usedFiles.has(path.toLowerCase()); i++) path = basePath.replace(/(\.[^./]+)?$/, ` (${i})$1`);
      usedFiles.add(path.toLowerCase());
      files.push({ path, data: new Uint8Array(await (await getFileBlob(v.fileId)).arrayBuffer()) });
      entry.versions.push({
        path,
        fileName: v.fileName,
        label: v.label,
        note: v.note,
        primary: v.id === doc.primaryVersionId,
        annotations: annotations
          .filter((a) => a.targetId === v.id)
          .map((a) => ({ kind: a.kind, locator: a.locator, quote: a.quote, occurrence: a.occurrence, comment: a.comment, color: a.color })),
      });
    }
    manifest.documents.push(entry);
    onProgress?.(++done, docs.length);
  }
  files.push({ path: LIBRARY_MANIFEST, data: JSON.stringify(manifest, null, 2) });
  return createZip(files);
}
