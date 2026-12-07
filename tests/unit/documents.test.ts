// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { freshDb } from '../helpers';
import { detectFormat, FormatError, titleFromFileName } from '@/core/documents/formats';
import { createZip, extractZip, listZipEntries, safeEntryPath, ZipError, ZIP_LIMITS } from '@/core/documents/zip';
import { diffLines, diffStats } from '@/shared/utilities/textDiff';
import { analyzeImport, commitImport } from '@/core/documents/importer';
import {
  addAnnotation,
  addVersion,
  createDocument,
  createFolder,
  deleteDocuments,
  deleteFolder,
  deleteVersion,
  ensureFolderPath,
  moveFolder,
  setPrimaryVersion,
  updateDocument,
} from '@/core/documents/repository';
import { getDb } from '@/core/database/db';
import { createBackup, restoreBackup } from '@/core/import-export/backup';

const pdfBytes = (body = 'hello') => new Blob([`%PDF-1.4\n% ${body}\n%%EOF`], { type: 'application/pdf' });
const text = (s: string) => new Blob([s], { type: 'text/plain' });

describe('formatos', () => {
  it('detecta pelo conteúdo, não pela extensão', async () => {
    expect((await detectFormat(pdfBytes(), 'livro.pdf')).format).toBe('pdf');
    expect((await detectFormat(pdfBytes(), 'sem-extensao')).format).toBe('pdf');
    expect((await detectFormat(text('# Título'), 'nota.md')).format).toBe('markdown');
    expect((await detectFormat(text('{"a":1}'), 'dados.json')).format).toBe('json');
    expect((await detectFormat(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'x.svg')).format).toBe('svg');
    expect((await detectFormat(new Blob([zipSync({ mimetype: strToU8('application/epub+zip') })]), 'a.epub')).format).toBe('epub');
    expect((await detectFormat(new Blob([zipSync({ 'word/document.xml': strToU8('<w/>') })]), 'a.docx')).format).toBe('docx');
    expect((await detectFormat(new Blob([zipSync({ 'a.txt': strToU8('x') })]), 'a.zip')).format).toBe('zip');
  });

  it('recusa conteúdo que não corresponde à extensão', async () => {
    await expect(detectFormat(text('não sou pdf'), 'falso.pdf')).rejects.toBeInstanceOf(FormatError);
    await expect(detectFormat(text('{quebrado'), 'x.json')).rejects.toBeInstanceOf(FormatError);
    await expect(detectFormat(new Blob([]), 'vazio.txt')).rejects.toBeInstanceOf(FormatError);
    await expect(detectFormat(text('x'), 'programa.exe')).rejects.toBeInstanceOf(FormatError);
  });

  it('gera título a partir do nome', () => {
    expect(titleFromFileName('pasta/Meu_Livro.pdf')).toBe('Meu Livro');
  });
});

describe('zip seguro', () => {
  it('ignora caminhos inseguros e arquivos de sistema', () => {
    expect(safeEntryPath('../fora.txt')).toBeNull();
    expect(safeEntryPath('/abs.txt')).toBeNull();
    expect(safeEntryPath('C:/x.txt')).toBeNull();
    expect(safeEntryPath('__MACOSX/a')).toBeNull();
    expect(safeEntryPath('dir/')).toBeNull();
    expect(safeEntryPath('a\\b.txt')).toBe('a/b.txt');
  });

  it('extrai e cria zips', async () => {
    const zip = await createZip([{ path: 'a/b.txt', data: 'olá' }, { path: 'a/b.txt', data: 'dup' }]);
    const entries = await extractZip(zip);
    expect(entries.map((e) => e.path)).toEqual(['a/b (2).txt', 'a/b.txt']);
    expect(new TextDecoder().decode(entries[1]!.data)).toBe('olá');
    expect((await listZipEntries(zip)).length).toBe(2);
  });

  it('recusa zip bomb e zip malformado', async () => {
    const big = new Uint8Array(4 * 1024 * 1024); // zeros: taxa de compressão enorme
    const bomb = zipSync({ 'zeros.bin': big }, { level: 9 });
    await expect(extractZip(bomb)).rejects.toBeInstanceOf(ZipError);
    await expect(extractZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).rejects.toBeInstanceOf(ZipError);
    expect(ZIP_LIMITS.maxRatio).toBeGreaterThan(10);
  });
});

describe('diferença de textos', () => {
  it('calcula adições e remoções', () => {
    const ops = diffLines(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e'])!;
    expect(diffStats(ops)).toEqual({ added: 2, removed: 1 });
    const rebuiltNew = ops.filter((o) => o.type !== 'remove').flatMap((o) => o.lines);
    const rebuiltOld = ops.filter((o) => o.type !== 'add').flatMap((o) => o.lines);
    expect(rebuiltNew).toEqual(['a', 'x', 'c', 'd', 'e']);
    expect(rebuiltOld).toEqual(['a', 'b', 'c', 'd']);
  });

  it('reconstrói ambos os lados em casos aleatórios', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let t = 0; t < 50; t++) {
      const a = Array.from({ length: Math.floor(rnd() * 30) }, () => String.fromCharCode(97 + Math.floor(rnd() * 4)));
      const b = Array.from({ length: Math.floor(rnd() * 30) }, () => String.fromCharCode(97 + Math.floor(rnd() * 4)));
      const ops = diffLines(a, b)!;
      expect(ops.filter((o) => o.type !== 'add').flatMap((o) => o.lines)).toEqual(a);
      expect(ops.filter((o) => o.type !== 'remove').flatMap((o) => o.lines)).toEqual(b);
    }
  });

  it('textos iguais não têm alterações', () => {
    expect(diffStats(diffLines(['a', 'b'], ['a', 'b'])!)).toEqual({ added: 0, removed: 0 });
  });
});

describe('biblioteca documental', () => {
  beforeEach(async () => {
    await freshDb();
  });

  it('cria documento, versões e anotações por versão', async () => {
    const doc = await createDocument({ blob: text('primeira'), fileName: 'notas.txt' });
    expect(doc.title).toBe('notas');
    const v2 = await addVersion(doc.id, { blob: text('segunda'), fileName: 'notas.txt' });
    const db = getDb();
    expect((await db.documents.get(doc.id))!.primaryVersionId).toBe(v2.id);
    expect((await db.documents.get(doc.id))!.versionCount).toBe(2);

    await addAnnotation(doc.primaryVersionId, { kind: 'note', locator: { chapter: 0 }, comment: 'na v1' });
    await addAnnotation(v2.id, { kind: 'bookmark', locator: { chapter: 0 } });
    await setPrimaryVersion(doc.id, doc.primaryVersionId);
    expect((await db.documents.get(doc.id))!.primaryVersionId).toBe(doc.primaryVersionId);

    await deleteVersion(v2.id);
    const anns = await db.annotations.where('documentId').equals(doc.id).toArray();
    expect(anns.map((a) => a.comment)).toEqual(['na v1']);
    await expect(deleteVersion(doc.primaryVersionId)).rejects.toThrow(/pelo menos uma/);
  });

  it('exclusão remove arquivos não referenciados, mas preserva compartilhados', async () => {
    const a = await createDocument({ blob: text('mesmo conteúdo'), fileName: 'a.txt' });
    const b = await createDocument({ blob: text('mesmo conteúdo'), fileName: 'b.txt' });
    const db = getDb();
    expect(await db.files.count()).toBe(1);
    await deleteDocuments([a.id]);
    expect(await db.files.count()).toBe(1);
    await deleteDocuments([b.id]);
    expect(await db.files.count()).toBe(0);
  });

  it('pastas: criação por caminho, exclusão sobe o conteúdo e impede ciclos', async () => {
    const leaf = await ensureFolderPath(null, ['Livros', 'Tormenta']);
    const again = await ensureFolderPath(null, ['livros', 'tormenta']);
    expect(again).toBe(leaf);
    const db = getDb();
    const livros = (await db.folders.toArray()).find((f) => f.name === 'Livros')!;
    const doc = await createDocument({ blob: text('x'), fileName: 'x.txt', folderId: leaf });
    await expect(moveFolder(livros.id, leaf)).rejects.toThrow(/dentro dela mesma/);
    await deleteFolder(leaf!);
    expect((await db.documents.get(doc.id))!.folderId).toBe(livros.id);
    const other = await createFolder('Outra', null);
    expect(other.parentId).toBeNull();
  });

  it('importação detecta duplicatas e aplica as ações escolhidas', async () => {
    const existing = await createDocument({ blob: text('conteúdo A'), fileName: 'a.txt' });
    const zip = zipSync({ 'sub/c.md': strToU8('# C'), '../mal.txt': strToU8('x') });
    const analysis = await analyzeImport([
      { file: text('conteúdo A'), name: 'copia.txt', dir: '' },
      { file: text('conteúdo B'), name: 'b.txt', dir: '' },
      { file: text('conteúdo B'), name: 'b2.txt', dir: '' },
      { file: new Blob([zip]), name: 'pacote.zip', dir: '' },
      { file: text('???'), name: 'x.exe', dir: '' },
    ]);
    const byName = Object.fromEntries(analysis.candidates.map((c) => [c.name, c]));
    expect(byName['copia.txt']!.duplicate).toMatchObject({ kind: 'identical', documentId: existing.id });
    expect(byName['b2.txt']!.duplicate?.inBatch).toBe(true);
    expect(byName['c.md']!.dir).toBe('pacote/sub');
    expect(byName['mal.txt']).toBeUndefined();
    expect(byName['x.exe']!.error).toBeTruthy();

    byName['copia.txt']!.action = 'newVersion';
    const report = await commitImport(analysis.candidates, { folderId: null, keepStructure: true });
    expect(report.imported).toBe(2);
    expect(report.versions).toBe(1);
    expect(report.ignored).toBe(2);
    const db = getDb();
    expect((await db.documents.get(existing.id))!.versionCount).toBe(2);
    expect((await db.folders.toArray()).map((f) => f.name).sort()).toEqual(['pacote', 'sub']);
  });

  it('edição registra histórico e entra no backup com dependências', async () => {
    const doc = await createDocument({ blob: text('x'), fileName: 'x.txt' });
    await updateDocument(doc.id, { title: 'Novo título', tags: ['regras', 'regras', ' t20 '] });
    const db = getDb();
    const d = (await db.documents.get(doc.id))!;
    expect(d.tags).toEqual(['regras', 't20']);
    expect(d.searchText).toContain('novo titulo');
    const backup = await createBackup(['documents']);
    expect(Object.keys(backup.tables).sort()).toEqual(['annotations', 'documentTexts', 'documentVersions', 'documents', 'files', 'folders']);
    await deleteDocuments([doc.id]);
    await restoreBackup(backup);
    expect((await db.documents.get(doc.id))!.title).toBe('Novo título');
    expect(await db.files.count()).toBe(1);
  });
});
