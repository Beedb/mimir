/**
 * Inicialização: abre o banco (executando migrações do Dexie), registra a
 * versão do esquema e trata bloqueios entre abas.
 */
import { CURRENT_SCHEMA_VERSION, getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { nowIso } from '@/shared/utilities/ids';

export interface InitResult {
  schemaVersion: number;
  firstRun: boolean;
}

export async function initialize(): Promise<InitResult> {
  const db = getDb();
  db.on('versionchange', () => {
    // Outra aba abriu uma versão mais nova do banco: fecha esta conexão para não bloquear a migração.
    db.close();
    notify.warning('O Mímir foi atualizado em outra aba.', 'Recarregue esta página para continuar.');
    return false;
  });
  await db.open();
  const meta = await db.meta.get('schemaVersion');
  const firstRun = !meta;
  if (meta?.value !== CURRENT_SCHEMA_VERSION) {
    await db.meta.put({ key: 'schemaVersion', value: CURRENT_SCHEMA_VERSION });
    await db.meta.put({ key: 'migratedAt', value: nowIso() });
  }
  return { schemaVersion: CURRENT_SCHEMA_VERSION, firstRun };
}
