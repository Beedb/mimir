// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from '../helpers';
import { testPackage } from '../fixtures/test-package';
import { zPackage } from '@/core/packages/schema';
import {
  applyUpdate,
  customizeEntry,
  deleteEntry,
  getPackage,
  installPackage,
  listVersions,
  planImport,
  removePackage,
  restoreVersion,
  saveEntry,
  systemCategories,
  systemContents,
  PackageError,
} from '@/core/packages/repository';
import { createExtension } from '@/core/packages/transform';
import { analyzeRestore, createBackup, parseBackup, restoreBackup, backupToBlob } from '@/core/import-export/backup';
import { loadSettings, resetSettingsSection, updateSettings } from '@/core/settings/service';
import { deleteRecord, saveRecord, undo, listHistory, UndoBlockedError } from '@/core/history/history';
import { storeFile } from '@/core/files/files';
import type { GenericRecord } from '@/core/database/types';

beforeEach(async () => {
  await freshDb();
});

describe('pacotes no banco', () => {
  it('instala, consulta e reconstrói', async () => {
    const plan = await planImport(testPackage());
    expect(plan.kind).toBe('new');
    if (plan.kind !== 'new') return;
    await installPackage(plan.pkg);
    const back = await getPackage('teste-base');
    expect(back!.entries.map((e) => e.id)).toEqual(['assunto-1', 'assunto-2']);
    const cats = await systemCategories('tormenta20');
    expect(cats.map((c) => c.id)).toEqual(['cat-a', 'sub-a1']);
    const contents = await systemContents('tormenta20');
    expect(contents).toHaveLength(2);
    expect((await planImport(testPackage())).kind).toBe('identical');
  });

  it('impede instalar id repetido', async () => {
    await installPackage(zPackage.parse(testPackage()));
    await expect(installPackage(zPackage.parse(testPackage()))).rejects.toBeInstanceOf(PackageError);
  });

  it('atualiza com decisões e preserva personalização local', async () => {
    await installPackage(zPackage.parse(testPackage()), 'import');
    const local = (await getPackage('teste-base'))!.entries[0]!;
    await saveEntry('teste-base', { ...local, summary: 'Minha versão' });
    const v2 = testPackage({ version: '1.1.0' });
    v2.entries![0]!.summary = 'Versão do autor';
    v2.entries!.push({ id: 'novo', type: 'regra', title: 'Novo', category: 'cat-a', sections: [] });
    const plan = await planImport(v2);
    expect(plan.kind).toBe('update');
    if (plan.kind !== 'update') return;
    expect(plan.direction).toBe('upgrade');
    const decisions = Object.fromEntries(plan.diff.changes.map((c) => [c.key, !c.conflictsWithLocal]));
    await applyUpdate(plan.pkg, plan.diff, decisions);
    const after = (await getPackage('teste-base'))!;
    expect(after.version).toBe('1.1.0');
    expect(after.entries.find((e) => e.id === 'assunto-1')!.summary).toBe('Minha versão');
    expect(after.entries.some((e) => e.id === 'novo')).toBe(true);
    const versions = await listVersions('teste-base');
    expect(versions).toHaveLength(2);
    await restoreVersion(versions[1]!.id);
    expect((await getPackage('teste-base'))!.version).toBe('1.0.0');
  });

  it('conteúdo oficial é somente leitura', async () => {
    await installPackage(zPackage.parse(testPackage({ id: 'oficial', origin: 'official' })));
    const e = (await getPackage('oficial'))!.entries[0]!;
    await expect(saveEntry('oficial', { ...e, title: 'x' })).rejects.toThrow(/somente leitura/);
    await expect(deleteEntry('oficial:assunto-1')).rejects.toThrow();
  });

  it('extensão substitui assunto sem alterar o original', async () => {
    const base = zPackage.parse(testPackage({ id: 'oficial', origin: 'official' }));
    await installPackage(base);
    await installPackage(createExtension(base, 'minhas-regras', 'Minhas regras'), 'extension');
    await customizeEntry('oficial:assunto-1', 'minhas-regras');
    const list = await systemContents('tormenta20');
    const custom = list.find((c) => c.packageId === 'minhas-regras')!;
    expect(custom.replaces?.uid).toBe('oficial:assunto-1');
    expect(list.some((c) => c.uid === 'oficial:assunto-1')).toBe(false);
    expect((await getPackage('oficial'))!.entries[0]!.title).toBe('Assunto Um');
    await expect(removePackage('oficial')).rejects.toThrow(/dependem/);
    await removePackage('minhas-regras');
    await removePackage('oficial');
    expect(await systemContents('tormenta20')).toHaveLength(0);
  });
});

describe('configurações', () => {
  it('salva, valida e restaura por seção', async () => {
    await updateSettings('general', { theme: 'carmesim', userName: 'Ded' });
    let s = await loadSettings();
    expect(s.general.theme).toBe('carmesim');
    expect(s.rules.showReferences).toBe(true);
    await updateSettings('general', { fontScale: 99 as never });
    s = await loadSettings();
    expect(s.general.fontScale).toBe(1);
    expect(s.general.userName).toBe('Ded');
    await resetSettingsSection('general');
    expect((await loadSettings()).general.theme).toBe('pergaminho');
  });
});

describe('histórico e desfazer', () => {
  it('desfaz respeitando dependências', async () => {
    const log = { module: 'teste', action: 'salvar', summary: 'x' };
    await saveRecord<GenericRecord>('campaigns', { id: 'c1', name: 'A' }, log);
    await saveRecord<GenericRecord>('campaigns', { id: 'c1', name: 'B' }, log);
    const [latest, first] = await listHistory();
    await expect(undo(first!.id)).rejects.toBeInstanceOf(UndoBlockedError);
    await undo(latest!.id);
    expect((await (await freshDbRef()).campaigns.get('c1'))!.name).toBe('A');
  });

  it('desfaz exclusão', async () => {
    const log = { module: 'teste', action: 'x', summary: 'x' };
    await saveRecord<GenericRecord>('npcs', { id: 'n1', name: 'NPC' }, log);
    await deleteRecord('npcs', 'n1', log);
    const [del] = await listHistory();
    await undo(del!.id);
    expect((await (await freshDbRef()).npcs.get('n1'))!.name).toBe('NPC');
  });
});

describe('backup e restauração', () => {
  it('exporta, verifica integridade, analisa conflitos e restaura', async () => {
    await installPackage(zPackage.parse(testPackage()));
    await updateSettings('general', { userName: 'Ded' });
    await storeFile(new Blob(['abc'], { type: 'text/plain' }), 'a.txt');
    await saveRecord<GenericRecord>('characters', { id: 'p1', name: 'Herói' }, { module: 't', action: 'x', summary: 'x' });
    const backup = await createBackup();
    const text = await backupToBlob(backup).text();

    await freshDb();
    const parsed = await parseBackup(text);
    expect(parsed.integrity).toBe('ok');
    const analysis = await analyzeRestore(parsed.backup);
    expect(analysis.find((a) => a.table === 'contents')!.new).toBe(2);
    const report = await restoreBackup(parsed.backup);
    expect(report.inserted).toBeGreaterThan(0);
    expect((await getPackage('teste-base'))!.entries).toHaveLength(2);
    expect((await loadSettings()).general.userName).toBe('Ded');
    const db = await freshDbRef();
    const f = await db.files.toArray();
    expect(await f[0]!.blob.text()).toBe('abc');

    // Conflito: altera o personagem e restaura com estratégias diferentes
    await db.characters.update('p1', { name: 'Alterado' });
    const a2 = await analyzeRestore(parsed.backup);
    expect(a2.find((a) => a.table === 'characters')!.conflicts).toBe(1);
    await restoreBackup(parsed.backup, { tables: ['characters'], strategy: { characters: 'skip' } });
    expect((await db.characters.get('p1'))!.name).toBe('Alterado');
    await restoreBackup(parsed.backup, { tables: ['characters'], strategy: { characters: 'keepBoth' }, safetyBackup: true });
    expect(await db.characters.count()).toBe(2);
    expect(await db.backups.count()).toBe(1);
    await restoreBackup(parsed.backup, { tables: ['characters'], strategy: { characters: 'replace' } });
    expect((await db.characters.get('p1'))!.name).toBe('Herói');
  });

  it('detecta adulteração', async () => {
    const b = await createBackup(['settings']);
    const tampered = JSON.parse(JSON.stringify(b));
    tampered.tables.settings.push({ id: 'x', values: {}, updatedAt: '' });
    const parsed = await parseBackup(JSON.stringify(tampered));
    expect(parsed.integrity).toBe('mismatch');
  });

  it('rejeita arquivo que não é backup', async () => {
    await expect(parseBackup('{"format":"x"}')).rejects.toThrow(/não é um backup/);
  });
});

async function freshDbRef() {
  const { getDb } = await import('@/core/database/db');
  return getDb();
}
