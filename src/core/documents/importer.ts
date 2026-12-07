/**
 * Importação com revisão: os arquivos (individuais, pastas ou ZIP) são
 * analisados antes de gravar — formato real, metadados, duplicatas por hash
 * (idênticos) e por nome + tamanho + formato (prováveis). Nada é gravado até
 * o usuário confirmar a revisão.
 */
import { getDb } from '@/core/database/db';
import type { AnnotationColor, AnnotationKind, DocumentFormat, Locator } from '@/core/database/types';
import { logOperation } from '@/core/history/history';
import { sha256Hex } from '@/shared/utilities/canonical';
import { z } from 'zod';
import { baseName, detectFormat, FormatError, titleFromFileName } from './formats';
import {
  addVersion,
  createDocument,
  ensureFolderPath,
  importAnnotations,
  replaceDocumentContent,
  setPrimaryVersion,
  updateDocument,
} from './repository';
import { extractZip, ZipError } from './zip';

export type ImportAction = 'import' | 'ignore' | 'replace' | 'keepBoth' | 'newVersion';

export interface ImportSource {
  file: Blob;
  name: string;
  /** Caminho relativo de pastas (ex.: "Livros/Tormenta"), sem o nome do arquivo. */
  dir: string;
}

export interface ArchiveVersion {
  file: Blob;
  fileName: string;
  label: string;
  note?: string;
  primary: boolean;
  annotations: ArchiveAnnotation[];
}

export interface ArchiveAnnotation {
  kind: AnnotationKind;
  locator: Locator;
  quote?: string;
  occurrence?: number;
  comment?: string;
  color?: AnnotationColor;
}

export interface ImportCandidate {
  key: string;
  file: Blob;
  name: string;
  dir: string;
  size: number;
  title: string;
  format?: DocumentFormat;
  mimeType?: string;
  hash?: string;
  error?: string;
  /** Duplicata encontrada na biblioteca ou no próprio lote. */
  duplicate?: { kind: 'identical' | 'similar'; documentId?: string; title: string; inBatch?: boolean };
  action: ImportAction;
  /** Metadados vindos de uma exportação da Biblioteca Documental. */
  archive?: { tags: string[]; description?: string; author?: string; versions: ArchiveVersion[] };
}

export interface ImportAnalysis {
  candidates: ImportCandidate[];
  /** Erros gerais (ZIP inválido, etc.). */
  errors: string[];
}

let keySeq = 0;

/** Manifesto de exportação da biblioteca (ZIP organizado). */
export const LIBRARY_MANIFEST = 'mimir-biblioteca.json';
const zLocator = z.object({ page: z.number().int().min(0).max(1_000_000).optional(), chapter: z.number().int().min(0).max(1_000_000).optional(), scroll: z.number().min(0).max(1).optional() });
const zArchiveAnnotation = z.object({
  kind: z.enum(['note', 'highlight', 'bookmark']),
  locator: zLocator,
  quote: z.string().max(5000).optional(),
  occurrence: z.number().int().min(0).max(100000).optional(),
  comment: z.string().max(20000).optional(),
  color: z.enum(['gold', 'red', 'green', 'blue']).optional(),
});
export const zLibraryManifest = z.object({
  format: z.literal('mimir.documents'),
  formatVersion: z.literal(1),
  documents: z
    .array(
      z.object({
        title: z.string().max(300),
        folder: z.array(z.string().max(120)).max(20).default([]),
        tags: z.array(z.string().max(60)).max(30).default([]),
        description: z.string().max(5000).optional(),
        author: z.string().max(300).optional(),
        versions: z
          .array(
            z.object({
              path: z.string().max(1000),
              fileName: z.string().max(300),
              label: z.string().max(200),
              note: z.string().max(2000).optional(),
              primary: z.boolean().default(false),
              annotations: z.array(zArchiveAnnotation).max(20000).default([]),
            }),
          )
          .min(1)
          .max(200),
      }),
    )
    .max(20000),
});
export type LibraryManifest = z.infer<typeof zLibraryManifest>;

function toBlob(data: Uint8Array): Blob {
  return new Blob([data as BlobPart]);
}

/** Expande ZIPs (quando pedido) em fontes individuais. */
async function expandSources(sources: ImportSource[], expandZips: boolean, errors: string[]): Promise<(ImportSource & { archive?: ImportCandidate['archive'] })[]> {
  const out: (ImportSource & { archive?: ImportCandidate['archive'] })[] = [];
  for (const src of sources) {
    const isZip = /\.zip$/i.test(src.name);
    if (!isZip || !expandZips) {
      out.push(src);
      continue;
    }
    try {
      const entries = await extractZip(src.file);
      const zipDir = [src.dir, titleFromFileName(src.name)].filter(Boolean).join('/');
      const manifestEntry = entries.find((e) => e.path === LIBRARY_MANIFEST);
      if (manifestEntry) {
        const parsed = zLibraryManifest.safeParse(JSON.parse(new TextDecoder().decode(manifestEntry.data)));
        if (!parsed.success) {
          errors.push(`${src.name}: manifesto da biblioteca inválido — importado como arquivos comuns.`);
        } else {
          const byPath = new Map(entries.map((e) => [e.path, e.data]));
          for (const d of parsed.data.documents) {
            const versions: ArchiveVersion[] = [];
            for (const v of d.versions) {
              const data = byPath.get(v.path);
              if (!data) {
                errors.push(`${src.name}: arquivo ausente (${v.path}).`);
                continue;
              }
              versions.push({ file: toBlob(data), fileName: v.fileName, label: v.label, note: v.note, primary: v.primary, annotations: v.annotations });
            }
            if (!versions.length) continue;
            const primary = versions.find((v) => v.primary) ?? versions[0]!;
            out.push({
              file: primary.file,
              name: primary.fileName,
              dir: [src.dir, ...d.folder].filter(Boolean).join('/'),
              archive: { tags: d.tags, description: d.description, author: d.author, versions },
            });
            // Título vem do manifesto.
            (out[out.length - 1] as ImportSource & { title?: string }).title = d.title;
          }
          continue;
        }
      }
      for (const e of entries) {
        if (e.path === LIBRARY_MANIFEST) continue;
        const parts = e.path.split('/');
        const name = parts.pop()!;
        out.push({ file: toBlob(e.data), name, dir: [zipDir, ...parts].filter(Boolean).join('/') });
      }
    } catch (e) {
      errors.push(`${src.name}: ${e instanceof ZipError ? e.message : `não foi possível ler o ZIP (${(e as Error).message})`}`);
    }
  }
  return out;
}

export async function analyzeImport(sources: ImportSource[], opts: { expandZips?: boolean } = {}): Promise<ImportAnalysis> {
  const errors: string[] = [];
  const expanded = await expandSources(sources, opts.expandZips ?? true, errors);
  const db = getDb();
  const existing = await db.documents.toArray();
  const byHash = new Map(existing.map((d) => [d.hash, d]));
  const versionHashes = new Map<string, string>();
  for (const v of await db.documentVersions.toArray()) versionHashes.set(v.hash, v.documentId);
  const docsById = new Map(existing.map((d) => [d.id, d]));

  const candidates: ImportCandidate[] = [];
  const batchHashes = new Map<string, ImportCandidate>();
  for (const src of expanded) {
    const c: ImportCandidate = {
      key: `c${++keySeq}`,
      file: src.file,
      name: baseName(src.name),
      dir: src.dir,
      size: src.file.size,
      title: (src as { title?: string }).title ?? titleFromFileName(src.name),
      action: 'import',
      archive: src.archive,
    };
    try {
      const det = await detectFormat(src.file, src.name);
      c.format = det.format;
      c.mimeType = det.mimeType;
      c.hash = await sha256Hex(src.file);
    } catch (e) {
      c.error = e instanceof FormatError || e instanceof ZipError ? e.message : `Arquivo ilegível: ${(e as Error).message}`;
      c.action = 'ignore';
      candidates.push(c);
      continue;
    }
    const identical = byHash.get(c.hash!) ?? docsById.get(versionHashes.get(c.hash!) ?? '');
    const similar = !identical ? existing.find((d) => d.fileName.toLowerCase() === c.name.toLowerCase() && d.size === c.size && d.format === c.format) : undefined;
    const inBatch = batchHashes.get(c.hash!);
    if (identical) {
      c.duplicate = { kind: 'identical', documentId: identical.id, title: identical.title };
      c.action = 'ignore';
    } else if (similar) {
      c.duplicate = { kind: 'similar', documentId: similar.id, title: similar.title };
      c.action = 'ignore';
    } else if (inBatch) {
      c.duplicate = { kind: 'identical', title: inBatch.title, inBatch: true };
      c.action = 'ignore';
    } else batchHashes.set(c.hash!, c);
    candidates.push(c);
  }
  return { candidates, errors };
}

export interface ImportReport {
  imported: number;
  replaced: number;
  versions: number;
  ignored: number;
  failed: { name: string; error: string }[];
  documentIds: string[];
}

export async function commitImport(
  candidates: ImportCandidate[],
  opts: { folderId: string | null; keepStructure: boolean; onProgress?: (done: number, total: number) => void },
): Promise<ImportReport> {
  const report: ImportReport = { imported: 0, replaced: 0, versions: 0, ignored: 0, failed: [], documentIds: [] };
  const total = candidates.length;
  let done = 0;
  for (const c of candidates) {
    try {
      if (c.action === 'ignore' || c.error || !c.format) {
        report.ignored++;
        continue;
      }
      const target = c.duplicate?.documentId;
      if (c.action === 'replace' && target) {
        await replaceDocumentContent(target, { blob: c.file, fileName: c.name });
        report.replaced++;
        report.documentIds.push(target);
        continue;
      }
      if (c.action === 'newVersion' && target) {
        await addVersion(target, { blob: c.file, fileName: c.name }, true);
        report.versions++;
        report.documentIds.push(target);
        continue;
      }
      const folderId = opts.keepStructure && c.dir ? await ensureFolderPath(opts.folderId, c.dir.split('/')) : opts.folderId;
      if (c.archive) {
        const [first, ...rest] = c.archive.versions;
        const doc = await createDocument({ blob: first!.file, fileName: first!.fileName, label: first!.label, note: first!.note, title: c.title, folderId, tags: c.archive.tags, description: c.archive.description, author: c.archive.author });
        const versionIds: string[] = [doc.primaryVersionId];
        for (const v of rest) versionIds.push((await addVersion(doc.id, { blob: v.file, fileName: v.fileName, label: v.label, note: v.note }, false)).id);
        const primaryIdx = c.archive.versions.findIndex((v) => v.primary);
        if (primaryIdx > 0) await setPrimaryVersion(doc.id, versionIds[primaryIdx]!);
        for (const [i, v] of c.archive.versions.entries()) await importAnnotations(versionIds[i]!, v.annotations);
        report.imported++;
        report.documentIds.push(doc.id);
      } else {
        const doc = await createDocument({ blob: c.file, fileName: c.name, title: c.title, folderId });
        if (c.title.trim() && c.title !== doc.title) await updateDocument(doc.id, { title: c.title });
        report.imported++;
        report.documentIds.push(doc.id);
      }
    } catch (e) {
      report.failed.push({ name: c.name, error: (e as Error).message });
    } finally {
      opts.onProgress?.(++done, total);
    }
  }
  await logOperation({
    module: 'documentos',
    action: 'importar',
    summary: `Importação: ${report.imported} novo(s), ${report.replaced} substituído(s), ${report.versions} nova(s) versão(ões), ${report.ignored} ignorado(s)`,
  });
  return report;
}
