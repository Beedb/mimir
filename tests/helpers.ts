import { MimirDatabase, setDb } from '@/core/database/db';

/** Cria um banco isolado para cada teste. */
export async function freshDb(): Promise<MimirDatabase> {
  const db = new MimirDatabase(`mimir-test-${crypto.randomUUID()}`);
  await db.open();
  setDb(db);
  return db;
}
