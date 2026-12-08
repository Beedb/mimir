/**
 * Biblioteca de imagens: importação com detecção de duplicatas (SHA-256),
 * pastas, tags, favoritos, edição não destrutiva e onde cada imagem é usada.
 */
import { getDb } from '@/core/database/db';
import { deleteRecord, saveRecord } from '@/core/history/history';
import { sha256Hex } from '@/shared/utilities/canonical';
import { createId, nowIso } from '@/shared/utilities/ids';
import { clampCrop, normalizeFolder, normalizeTags } from './geometry';
import { NO_EDIT, type ImageRecord } from './types';

export const IMAGES_MODULE = 'images';
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

export type ImageDraft = Omit<ImageRecord, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<ImageRecord, 'createdAt' | 'updatedAt' | 'rev'>>;

/** Medidas e miniatura; no navegador vêm de `render.ts`, nos testes de um stub. */
export type ImageProbe = (blob: Blob) => Promise<{ width: number; height: number; thumb: string }>;

export function normalizeImage<T extends Partial<ImageDraft>>(r: T): T & ImageDraft {
  const out = {
    schemaVersion: 1,
    name: '',
    fileId: '',
    hash: '',
    type: '',
    size: 0,
    width: 0,
    height: 0,
    folderId: '',
    tags: [],
    favorite: false,
    description: '',
    credits: '',
    thumb: '',
    ...r,
  } as T & ImageDraft;
  out.edit = { ...NO_EDIT, ...(r.edit ?? {}) };
  out.edit.crop = clampCrop(out.edit.crop);
  out.tags = normalizeTags(out.tags);
  out.folderId = normalizeFolder(out.folderId);
  return out;
}

export async function getImage(id: string): Promise<ImageRecord | undefined> {
  const r = (await getDb().images.get(id)) as unknown as ImageRecord | undefined;
  return r ? (normalizeImage(r) as ImageRecord) : undefined;
}

export async function listImages(): Promise<ImageRecord[]> {
  const rows = (await getDb().images.toArray()) as unknown as ImageRecord[];
  return rows.map((r) => normalizeImage(r) as ImageRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveImage(r: ImageDraft, summary: string, action = 'editar'): Promise<ImageRecord> {
  const n = normalizeImage(r);
  if (!n.name.trim()) throw new Error('Dê um nome à imagem.');
  if (!n.fileId) throw new Error('Imagem sem arquivo.');
  return saveRecord<ImageRecord>('images', n, { module: IMAGES_MODULE, action, summary, entityType: 'images' });
}

/** Exclui o registro. O arquivo original fica guardado (permite desfazer pelo histórico). */
export async function deleteImage(r: Pick<ImageRecord, 'id' | 'name'>): Promise<void> {
  await deleteRecord('images', r.id, { module: IMAGES_MODULE, action: 'excluir', summary: `Imagem "${r.name}" excluída`, entityType: 'images' });
}

export async function findByHash(hash: string): Promise<ImageRecord[]> {
  const rows = (await getDb().images.where('hash').equals(hash).toArray()) as unknown as ImageRecord[];
  return rows.map((r) => normalizeImage(r) as ImageRecord);
}

export type AddResult = { status: 'criada'; image: ImageRecord } | { status: 'duplicada'; existing: ImageRecord };

/**
 * Adiciona uma imagem. Se já houver outra com o mesmo conteúdo, devolve
 * `duplicada` (a menos que `allowDuplicate`).
 */
export async function addImage(
  blob: Blob,
  fileName: string,
  probe: ImageProbe,
  opts: { folder?: string; tags?: string[]; allowDuplicate?: boolean } = {},
): Promise<AddResult> {
  if (!blob.type.startsWith('image/')) throw new Error(`"${fileName}" não é uma imagem.`);
  if (blob.size > MAX_IMAGE_BYTES) throw new Error(`"${fileName}" passa de 50 MB.`);
  const hash = await sha256Hex(blob);
  const dup = await findByHash(hash);
  if (dup.length && !opts.allowDuplicate) return { status: 'duplicada', existing: dup[0]! };
  const db = getDb();
  let file = await db.files.where('hash').equals(hash).first();
  if (!file) {
    file = { id: createId(), hash, name: fileName, type: blob.type, size: blob.size, blob, createdAt: nowIso() };
    await db.files.put(file);
  }
  const meta = await probe(blob);
  const image = await saveImage(
    normalizeImage({
      id: createId(),
      name: fileName.replace(/\.[a-z0-9]+$/i, '') || fileName,
      fileId: file.id,
      hash,
      type: blob.type,
      size: blob.size,
      width: meta.width,
      height: meta.height,
      thumb: meta.thumb,
      folderId: opts.folder ?? '',
      tags: opts.tags ?? [],
    }),
    `Imagem "${fileName}" importada`,
    'criar',
  );
  return { status: 'criada', image };
}

export async function getImageBlob(r: Pick<ImageRecord, 'fileId'>): Promise<Blob> {
  const f = await getDb().files.get(r.fileId);
  if (!f) throw new Error('Arquivo original não encontrado no armazenamento.');
  return f.blob;
}

/** Grupos de imagens com o mesmo conteúdo. */
export function duplicateGroups(list: ImageRecord[]): ImageRecord[][] {
  const by = new Map<string, ImageRecord[]>();
  for (const r of list) by.set(r.hash, [...(by.get(r.hash) ?? []), r]);
  return [...by.values()].filter((g) => g.length > 1);
}

export function folderTree(list: Pick<ImageRecord, 'folderId'>[]): string[] {
  const set = new Set<string>();
  for (const r of list) {
    const parts = r.folderId.split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/'));
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export interface ImageUsage {
  type: 'mapa' | 'personagem' | 'npc';
  id: string;
  label: string;
  href: string;
}

/** Onde a imagem é usada: fundo de mapas e retratos de personagens e NPCs. */
export async function imageUsages(id: string): Promise<ImageUsage[]> {
  const db = getDb();
  type Row = { id: string; name: string; imageId?: string; portraitImageId?: string };
  const maps = (await db.maps.toArray()) as unknown as Row[];
  const chars = (await db.characters.toArray()) as unknown as Row[];
  const npcs = (await db.npcs.toArray()) as unknown as Row[];
  return [
    ...maps.filter((m) => m.imageId === id).map((m): ImageUsage => ({ type: 'mapa', id: m.id, label: m.name, href: `/mapas/${m.id}` })),
    ...chars.filter((c) => c.portraitImageId === id).map((c): ImageUsage => ({ type: 'personagem', id: c.id, label: c.name, href: `/personagens/${c.id}` })),
    ...npcs.filter((n) => n.portraitImageId === id).map((n): ImageUsage => ({ type: 'npc', id: n.id, label: n.name, href: `/npcs/${n.id}` })),
  ];
}
