/**
 * Favoritos e recentes — compartilhados pelas bibliotecas (regras, documentos...).
 */
import { getDb } from '@/core/database/db';
import { nowIso } from '@/shared/utilities/ids';

export const RECENTS_LIMIT = 50;

export async function toggleFavorite(kind: string, targetId: string, label: string): Promise<boolean> {
  const db = getDb();
  const id = `${kind}:${targetId}`;
  if (await db.favorites.get(id)) {
    await db.favorites.delete(id);
    return false;
  }
  await db.favorites.put({ id, kind, targetId, label, createdAt: nowIso() });
  return true;
}

export async function recordRecent(kind: string, targetId: string, label: string): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.recents, async () => {
    await db.recents.put({ id: `${kind}:${targetId}`, kind, targetId, label, at: nowIso() });
    const all = await db.recents.where('kind').equals(kind).sortBy('at');
    const excess = all.length - RECENTS_LIMIT;
    if (excess > 0) await db.recents.bulkDelete(all.slice(0, excess).map((r) => r.id));
  });
}

export async function clearRecents(kind?: string): Promise<void> {
  const db = getDb();
  if (kind) await db.recents.where('kind').equals(kind).delete();
  else await db.recents.clear();
}
