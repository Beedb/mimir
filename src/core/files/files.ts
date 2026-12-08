/**
 * Gerenciamento de arquivos binários (Blob) com deduplicação por hash.
 */
import { getDb } from '@/core/database/db';
import type { FileRecord } from '@/core/database/types';
import { sha256Hex } from '@/shared/utilities/canonical';
import { createId, nowIso } from '@/shared/utilities/ids';

/** Assinaturas mínimas para validar o tipo real de arquivos importados. */
const SIGNATURES: { type: string; bytes: number[]; offset?: number }[] = [
  { type: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { type: 'image/webp', bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 },
  { type: 'application/zip', bytes: [0x50, 0x4b, 0x03, 0x04] },
];

export async function sniffType(blob: Blob): Promise<string | null> {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  for (const sig of SIGNATURES) {
    const off = sig.offset ?? 0;
    if (sig.bytes.every((b, i) => head[off + i] === b)) return sig.type;
  }
  return null;
}

/** Guarda um arquivo; se já existir um com o mesmo hash, reutiliza-o. */
export async function storeFile(blob: Blob, name: string): Promise<{ record: FileRecord; deduplicated: boolean }> {
  const db = getDb();
  const hash = await sha256Hex(blob);
  const existing = await db.files.where('hash').equals(hash).first();
  if (existing) return { record: existing, deduplicated: true };
  const record: FileRecord = { id: createId(), hash, name, type: blob.type || 'application/octet-stream', size: blob.size, blob, createdAt: nowIso() };
  await db.files.put(record);
  return { record, deduplicated: false };
}

export async function readFileAsText(file: Blob): Promise<string> {
  return file.text();
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('Falha ao ler o arquivo.'));
    r.readAsDataURL(file);
  });
}

// ---------- Arquivos órfãos ----------

export interface OrphanFile {
  id: string;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  /** Algum registro excluído no histórico aponta para ele (desfazer a exclusão o usaria). */
  inHistory: boolean;
}

/** Arquivos que nenhum documento, imagem ou mapa usa mais. */
export async function findOrphanFiles(): Promise<OrphanFile[]> {
  const db = getDb();
  const used = new Set<string>();
  for (const v of await db.documentVersions.toArray()) used.add(v.fileId);
  for (const t of ['images', 'maps'] as const) for (const r of (await db.table(t).toArray()) as { fileId?: string }[]) if (r.fileId) used.add(r.fileId);
  const historyRefs = new Set<string>();
  await db.history.each((h) => {
    const b = h.before as { fileId?: unknown } | null | undefined;
    if (b && typeof b.fileId === 'string') historyRefs.add(b.fileId);
  });
  const out: OrphanFile[] = [];
  await db.files.each((f) => {
    if (!used.has(f.id)) out.push({ id: f.id, name: f.name, type: f.type, size: f.size, createdAt: f.createdAt, inHistory: historyRefs.has(f.id) });
  });
  return out.sort((a, b) => b.size - a.size);
}

/** Apaga os arquivos indicados se ainda estiverem órfãos; devolve quantos e quantos bytes. */
export async function deleteOrphanFiles(ids: string[]): Promise<{ count: number; bytes: number }> {
  const orphans = new Map((await findOrphanFiles()).map((o) => [o.id, o]));
  const db = getDb();
  let count = 0;
  let bytes = 0;
  for (const id of ids) {
    const o = orphans.get(id);
    if (!o) continue;
    await db.files.delete(id);
    count++;
    bytes += o.size;
  }
  return { count, bytes };
}
