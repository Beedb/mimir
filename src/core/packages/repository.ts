/**
 * Persistência de pacotes e assuntos no IndexedDB.
 * Todas as operações que alteram mais de um registro usam transação.
 */
import { getDb } from '@/core/database/db';
import type { ContentRecord, PackageRecord, PackageVersionRecord } from '@/core/database/types';
import { events } from '@/core/events/eventBus';
import { canonicalJson, sha256Hex } from '@/shared/utilities/canonical';
import { createId, normalizeSearch, nowIso } from '@/shared/utilities/ids';
import { historyStamp } from '@/core/history/history';
import { applyDecisions, compareSemver, diffPackages, type PackageDiff } from './diff';
import type { Category, ContentOrigin, Entry, MimirPackage, Section } from './schema';
import { validatePackage, type ValidateOptions } from './validate';

export const entryUid = (packageId: string, entryId: string) => `${packageId}:${entryId}`;

export class PackageError extends Error {}

/** Um pacote é editável se não for oficial, ou se estiver em autoria no Mímir. */
export function isPackageEditable(rec: Pick<PackageRecord, 'origin' | 'authoring'>): boolean {
  return rec.origin !== 'official' || rec.authoring === true;
}

/** Ativa/encerra a autoria de um pacote criado no Mímir. */
export async function setAuthoring(packageId: string, authoring: boolean): Promise<void> {
  const db = getDb();
  const rec = await db.packages.get(packageId);
  if (!rec) throw new PackageError('Pacote não encontrado.');
  if (authoring && rec.installedFrom === 'import' && rec.origin === 'official') {
    throw new PackageError('Pacotes oficiais importados são somente leitura. Duplique-o ou crie uma extensão para personalizar.');
  }
  await db.packages.update(packageId, { authoring, updatedAt: nowIso() });
  events.emit('packages:changed', { packageId, reason: 'edit' });
}

function sectionText(sections: Section[] | undefined): string {
  return (sections ?? []).map((s) => `${s.title} ${s.content ?? ''} ${sectionText(s.sections)}`).join(' ');
}

export function effectiveOrigin(entry: Entry, pkgOrigin: ContentOrigin): ContentOrigin {
  if (pkgOrigin !== 'official') return entry.origin === 'official' ? pkgOrigin : (entry.origin ?? pkgOrigin);
  return entry.origin ?? pkgOrigin;
}

export function toContentRecord(pkg: Pick<MimirPackage, 'id' | 'system' | 'origin'>, entry: Entry, position: number, locallyModified = false): ContentRecord {
  return {
    uid: entryUid(pkg.id, entry.id),
    packageId: pkg.id,
    entryId: entry.id,
    system: pkg.system,
    type: entry.type,
    category: entry.category,
    title: entry.title,
    origin: effectiveOrigin(entry, pkg.origin),
    overrides: entry.overrides,
    position,
    searchText: normalizeSearch(`${entry.title} ${entry.summary ?? ''} ${(entry.tags ?? []).join(' ')} ${sectionText(entry.sections)}`).slice(0, 100_000),
    data: entry,
    locallyModified,
    updatedAt: nowIso(),
  };
}

export async function packageHash(pkg: MimirPackage): Promise<string> {
  const { createdAt: _c, updatedAt: _u, ...rest } = pkg;
  return sha256Hex(canonicalJson(rest));
}

function manifestOf(pkg: MimirPackage): Omit<MimirPackage, 'entries'> {
  const { entries: _e, ...manifest } = pkg;
  return manifest;
}

/** Reconstrói o pacote completo a partir do banco. */
export async function getPackage(id: string): Promise<MimirPackage | undefined> {
  const db = getDb();
  const rec = await db.packages.get(id);
  if (!rec) return undefined;
  const contents = await db.contents.where('packageId').equals(id).toArray();
  contents.sort((a, b) => a.position - b.position);
  return { ...structuredClone(rec.manifest), entries: contents.map((c) => c.data) } as MimirPackage;
}

export async function listPackages(): Promise<PackageRecord[]> {
  const all = await getDb().packages.toArray();
  return all.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

async function writePackage(
  pkg: MimirPackage,
  opts: {
    installedFrom: PackageRecord['installedFrom'];
    note?: string;
    locallyModified?: Set<string>;
    existing?: PackageRecord;
  },
): Promise<PackageRecord> {
  const db = getDb();
  const hash = await packageHash(pkg);
  const now = nowIso();
  const record: PackageRecord = {
    id: pkg.id,
    name: pkg.name,
    system: pkg.system,
    version: pkg.version,
    origin: pkg.origin,
    enabled: opts.existing?.enabled ?? true,
    extends: pkg.extends,
    manifest: { ...manifestOf(pkg), updatedAt: now },
    hash,
    entryCount: pkg.entries.length,
    installedFrom: opts.existing?.installedFrom ?? opts.installedFrom,
    authoring: opts.existing ? opts.existing.authoring : opts.installedFrom !== 'import' && opts.installedFrom !== 'restore',
    createdAt: opts.existing?.createdAt ?? now,
    updatedAt: now,
    rev: (opts.existing?.rev ?? 0) + 1,
  };
  const contents = pkg.entries.map((e, i) => toContentRecord(pkg, e, i, opts.locallyModified?.has(e.id) ?? false));
  const version: PackageVersionRecord = {
    id: createId(),
    packageId: pkg.id,
    version: pkg.version,
    installedAt: now,
    hash,
    note: opts.note,
    snapshot: structuredClone(pkg),
  };
  await db.transaction('rw', db.packages, db.contents, db.packageVersions, db.history, async () => {
    await db.contents.where('packageId').equals(pkg.id).delete();
    await db.packages.put(record);
    await db.contents.bulkPut(contents);
    await db.packageVersions.put(version);
    await db.history.put({
      ...historyStamp(),
      module: 'pacotes',
      action: opts.existing ? 'atualizar' : 'instalar',
      summary: `${opts.existing ? 'Atualizado' : 'Instalado'}: ${pkg.name} v${pkg.version}${opts.note ? ` — ${opts.note}` : ''}`,
      entityType: 'package',
      entityId: pkg.id,
      undoable: false,
    });
  });
  events.emit('packages:changed', { packageId: pkg.id, reason: opts.existing ? 'update' : 'install' });
  return record;
}

export async function validationContext(system?: string, excludePackage?: string): Promise<ValidateOptions> {
  const { listSystems, getSystem } = await import('@/systems/registry');
  const db = getDb();
  const cats = new Set<string>();
  const pkgs = system ? await db.packages.where('system').equals(system).toArray() : [];
  for (const p of pkgs) if (p.id !== excludePackage) for (const c of p.manifest.categories) cats.add(c.id);
  const adapter = system ? getSystem(system) : undefined;
  for (const c of adapter?.defaultCategories ?? []) cats.add(c.id);
  return {
    knownCategories: cats,
    knownSystems: listSystems().map((s) => s.id),
    knownTypes: adapter ? adapter.entryTypes.map((t) => t.id) : undefined,
  };
}

export type ImportPlan =
  | { kind: 'invalid'; errors: string[]; warnings: string[] }
  | { kind: 'new'; pkg: MimirPackage; warnings: string[]; missingDependencies: string[] }
  | { kind: 'identical'; pkg: MimirPackage; warnings: string[] }
  | {
      kind: 'update';
      pkg: MimirPackage;
      current: MimirPackage;
      diff: PackageDiff;
      direction: 'upgrade' | 'downgrade' | 'same-version';
      warnings: string[];
    };

/** Analisa um pacote antes de importar — nada é gravado. */
export async function planImport(raw: unknown): Promise<ImportPlan> {
  const system = raw && typeof raw === 'object' && typeof (raw as { system?: unknown }).system === 'string' ? (raw as { system: string }).system : undefined;
  const rawId = raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string' ? (raw as { id: string }).id : undefined;
  const v = validatePackage(raw, await validationContext(system, rawId));
  if (!v.ok || !v.pkg) return { kind: 'invalid', errors: v.errors, warnings: v.warnings };
  const pkg = v.pkg;
  const db = getDb();
  const existing = await db.packages.get(pkg.id);
  if (!existing) {
    const missing: string[] = [];
    for (const d of pkg.dependencies ?? []) {
      const dep = await db.packages.get(d.id);
      if (!dep) missing.push(d.id);
      else if (d.minVersion && compareSemver(dep.version, d.minVersion) < 0) missing.push(`${d.id} (≥ ${d.minVersion})`);
    }
    return { kind: 'new', pkg, warnings: v.warnings, missingDependencies: missing };
  }
  const current = (await getPackage(pkg.id))!;
  if ((await packageHash(current)) === (await packageHash(pkg))) return { kind: 'identical', pkg, warnings: v.warnings };
  const localMods = (await db.contents.where('packageId').equals(pkg.id).toArray()).filter((c) => c.locallyModified).map((c) => c.entryId);
  const diff = diffPackages(current, pkg, { locallyModifiedEntries: localMods });
  const cmp = compareSemver(pkg.version, current.version);
  return { kind: 'update', pkg, current, diff, direction: cmp > 0 ? 'upgrade' : cmp < 0 ? 'downgrade' : 'same-version', warnings: v.warnings };
}

export async function installPackage(
  pkg: MimirPackage,
  installedFrom: PackageRecord['installedFrom'] = 'import',
  note?: string,
): Promise<PackageRecord> {
  if (await getDb().packages.get(pkg.id)) {
    throw new PackageError(`Já existe um pacote com o id "${pkg.id}". Use a atualização ou duplique com outro id.`);
  }
  return writePackage(pkg, { installedFrom, note });
}

/** Aplica uma atualização com aceitação individual de alterações. */
export async function applyUpdate(
  incoming: MimirPackage,
  diff: PackageDiff,
  decisions: Record<string, boolean>,
  note?: string,
): Promise<PackageRecord> {
  const db = getDb();
  const existing = await db.packages.get(incoming.id);
  const current = await getPackage(incoming.id);
  if (!existing || !current) throw new PackageError('Pacote a atualizar não encontrado.');
  const result = applyDecisions(current, incoming, diff, decisions);
  // Assuntos locais preservados continuam marcados como personalizados.
  const prevLocal = new Set(
    (await db.contents.where('packageId').equals(incoming.id).toArray()).filter((c) => c.locallyModified).map((c) => c.entryId),
  );
  const keepLocal = new Set<string>();
  for (const id of prevLocal) {
    const ch = diff.changes.find((c) => c.key === `entry:${id}`);
    if (!ch || decisions[ch.key] === false) keepLocal.add(id);
  }
  const accepted = diff.changes.filter((c) => decisions[c.key] !== false).length;
  return writePackage(result, {
    installedFrom: 'import',
    existing,
    locallyModified: keepLocal,
    note: note ?? `${accepted}/${diff.changes.length} alterações aceitas (de v${diff.fromVersion})`,
  });
}

export async function dependentsOf(packageId: string): Promise<PackageRecord[]> {
  const all = await getDb().packages.toArray();
  return all.filter((p) => p.extends === packageId || p.manifest.dependencies?.some((d) => d.id === packageId));
}

export async function removePackage(packageId: string, opts: { keepVersions?: boolean } = {}): Promise<void> {
  const deps = await dependentsOf(packageId);
  if (deps.length) {
    throw new PackageError(`Outros pacotes dependem deste: ${deps.map((d) => d.name).join(', ')}. Remova-os primeiro.`);
  }
  const db = getDb();
  const rec = await db.packages.get(packageId);
  await db.transaction('rw', [db.packages, db.contents, db.packageVersions, db.favorites, db.recents, db.history], async () => {
    await db.contents.where('packageId').equals(packageId).delete();
    if (!opts.keepVersions) await db.packageVersions.where('packageId').equals(packageId).delete();
    await db.favorites.filter((f) => f.targetId.startsWith(`${packageId}:`)).delete();
    await db.recents.filter((f) => f.targetId.startsWith(`${packageId}:`)).delete();
    await db.packages.delete(packageId);
    await db.history.put({
      ...historyStamp(),
      module: 'pacotes',
      action: 'remover',
      summary: `Removido: ${rec?.name ?? packageId}`,
      entityType: 'package',
      entityId: packageId,
      undoable: false,
    });
  });
  events.emit('packages:changed', { packageId, reason: 'remove' });
}

export async function setPackageEnabled(packageId: string, enabled: boolean): Promise<void> {
  await getDb().packages.update(packageId, { enabled, updatedAt: nowIso() });
  events.emit('packages:changed', { packageId, reason: 'toggle' });
}

export async function listVersions(packageId: string): Promise<PackageVersionRecord[]> {
  const list = await getDb().packageVersions.where('packageId').equals(packageId).toArray();
  return list.sort((a, b) => b.installedAt.localeCompare(a.installedAt));
}

/** Restaura um snapshot do histórico de versões como nova versão instalada. */
export async function restoreVersion(versionId: string): Promise<PackageRecord> {
  const db = getDb();
  const v = await db.packageVersions.get(versionId);
  if (!v) throw new PackageError('Versão não encontrada.');
  const existing = await db.packages.get(v.packageId);
  return writePackage(structuredClone(v.snapshot), {
    installedFrom: 'restore',
    existing,
    note: `Restaurada a versão ${v.version} de ${new Date(v.installedAt).toLocaleString('pt-BR')}`,
  });
}

// ---------- Edição de conteúdo ----------

/** Recalcula o hash de integridade após edições locais. */
export async function refreshHash(packageId: string): Promise<void> {
  const pkg = await getPackage(packageId);
  if (pkg) await getDb().packages.update(packageId, { hash: await packageHash(pkg) });
}

async function touchPackage(packageId: string) {
  const db = getDb();
  const count = await db.contents.where('packageId').equals(packageId).count();
  const rec = await db.packages.get(packageId);
  if (!rec) return;
  await db.packages.update(packageId, {
    entryCount: count,
    updatedAt: nowIso(),
    rev: rec.rev + 1,
    manifest: { ...rec.manifest, updatedAt: nowIso() },
  });
}

export async function getContent(uid: string): Promise<ContentRecord | undefined> {
  return getDb().contents.get(uid);
}

/** Grava (cria ou edita) um assunto. Conteúdo oficial é somente leitura. */
export async function saveEntry(
  packageId: string,
  entry: Entry,
  opts: { previousId?: string; isNew?: boolean } = {},
): Promise<ContentRecord> {
  const db = getDb();
  const pkgRec = await db.packages.get(packageId);
  if (!pkgRec) throw new PackageError('Pacote não encontrado.');
  if (!isPackageEditable(pkgRec)) throw new PackageError('Pacotes oficiais são somente leitura. Crie uma extensão para personalizar.');
  const prevUid = entryUid(packageId, opts.previousId ?? entry.id);
  const prev = await db.contents.get(prevUid);
  if (prev?.origin === 'official' && !pkgRec.authoring) throw new PackageError('Conteúdo oficial é somente leitura.');
  if (opts.previousId && opts.previousId !== entry.id && (await db.contents.get(entryUid(packageId, entry.id)))) {
    throw new PackageError(`Já existe um assunto com o id "${entry.id}" neste pacote.`);
  }
  if (opts.isNew && (await db.contents.get(entryUid(packageId, entry.id)))) {
    throw new PackageError(`Já existe um assunto com o id "${entry.id}" neste pacote.`);
  }
  const position = prev?.position ?? (await db.contents.where('packageId').equals(packageId).count());
  const imported = pkgRec.installedFrom === 'import';
  const rec = toContentRecord(pkgRec.manifest, entry, position, imported || (prev?.locallyModified ?? false));
  await db.transaction('rw', db.contents, db.packages, db.history, async () => {
    if (prev && prevUid !== rec.uid) await db.contents.delete(prevUid);
    await db.contents.put(rec);
    await touchPackage(packageId);
    await db.history.put({
      ...historyStamp(),
      module: 'regras',
      action: prev ? 'editar-assunto' : 'criar-assunto',
      summary: `${prev ? 'Editado' : 'Criado'}: ${entry.title} (${pkgRec.name})`,
      entityType: 'content',
      entityId: rec.uid,
      table: 'contents',
      before: prev ?? null,
      after: rec,
      undoable: false,
    });
  });
  await refreshHash(packageId);
  events.emit('content:changed', { uid: rec.uid, reason: prev ? 'edit' : 'create' });
  return rec;
}

export async function deleteEntry(uid: string): Promise<void> {
  const db = getDb();
  const rec = await db.contents.get(uid);
  if (!rec) return;
  const pkgRec = await db.packages.get(rec.packageId);
  if (!pkgRec || (rec.origin === 'official' && !pkgRec.authoring) || !isPackageEditable(pkgRec)) {
    throw new PackageError('Conteúdo oficial não pode ser excluído.');
  }
  await db.transaction('rw', [db.contents, db.packages, db.favorites, db.recents, db.history], async () => {
    await db.contents.delete(uid);
    await db.favorites.where('targetId').equals(uid).delete();
    await db.recents.where('targetId').equals(uid).delete();
    await touchPackage(rec.packageId);
    await db.history.put({
      ...historyStamp(),
      module: 'regras',
      action: 'excluir-assunto',
      summary: `Excluído: ${rec.title}`,
      entityType: 'content',
      entityId: uid,
      table: 'contents',
      before: rec,
      after: null,
      undoable: false,
    });
  });
  await refreshHash(rec.packageId);
  events.emit('content:changed', { uid, reason: 'delete' });
}

/** Atualiza metadados, categorias, fontes e regras de um pacote editável. */
export async function updateManifest(packageId: string, patch: Partial<Omit<MimirPackage, 'entries' | 'id' | 'format' | 'formatVersion'>>): Promise<void> {
  const db = getDb();
  const rec = await db.packages.get(packageId);
  if (!rec) throw new PackageError('Pacote não encontrado.');
  if (!isPackageEditable(rec)) throw new PackageError('Pacotes oficiais são somente leitura.');
  const manifest = { ...rec.manifest, ...patch, updatedAt: nowIso() };
  // Revalida o pacote completo antes de gravar.
  const full = { ...manifest, entries: (await db.contents.where('packageId').equals(packageId).toArray()).map((c) => c.data) };
  const v = validatePackage(full, await validationContext(manifest.system, packageId));
  if (!v.ok) throw new PackageError(v.errors.join('\n'));
  await db.packages.update(packageId, {
    manifest,
    name: manifest.name,
    version: manifest.version,
    origin: manifest.origin,
    extends: manifest.extends,
    updatedAt: nowIso(),
    rev: rec.rev + 1,
  });
  await refreshHash(packageId);
  events.emit('packages:changed', { packageId, reason: 'edit' });
}

/** Salva uma nova versão (snapshot) do pacote editável no histórico de versões. */
export async function commitVersion(packageId: string, version: string, note?: string): Promise<void> {
  await updateManifest(packageId, { version });
  const pkg = await getPackage(packageId);
  if (!pkg) return;
  await getDb().packageVersions.put({
    id: createId(),
    packageId,
    version,
    installedAt: nowIso(),
    hash: await packageHash(pkg),
    note: note ?? 'Versão salva manualmente',
    snapshot: pkg,
  });
  events.emit('packages:changed', { packageId, reason: 'edit' });
}

// ---------- Consulta por sistema ----------

export interface SystemCategory extends Category {
  packageIds: string[];
}

/** Categorias de um sistema, unificadas entre os pacotes ativos. */
export async function systemCategories(system: string): Promise<SystemCategory[]> {
  const pkgs = (await getDb().packages.where('system').equals(system).toArray()).filter((p) => p.enabled);
  const removed = new Set(pkgs.flatMap((p) => p.manifest.removeCategories ?? []));
  const map = new Map<string, SystemCategory>();
  for (const p of pkgs.sort((a, b) => (a.extends ? 1 : 0) - (b.extends ? 1 : 0))) {
    for (const c of p.manifest.categories) {
      const prev = map.get(c.id);
      if (prev) {
        prev.packageIds.push(p.id);
        // Extensões podem reorganizar (ordem/pai) categorias existentes.
        if (p.extends) Object.assign(prev, { ...c, packageIds: prev.packageIds });
      } else map.set(c.id, { ...c, packageIds: [p.id] });
    }
  }
  return [...map.values()]
    .filter((c) => !removed.has(c.id))
    .sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6) || a.name.localeCompare(b.name, 'pt-BR'));
}

export interface ResolvedContent extends ContentRecord {
  /** Assunto substituído por esta entrada (extensões). */
  replaces?: ContentRecord;
}

/** Assuntos visíveis de um sistema: pacotes ativos, com substituições aplicadas. */
export async function systemContents(system: string): Promise<ResolvedContent[]> {
  const db = getDb();
  const enabled = new Set((await db.packages.where('system').equals(system).toArray()).filter((p) => p.enabled).map((p) => p.id));
  const all = (await db.contents.where('system').equals(system).toArray()).filter((c) => enabled.has(c.packageId));
  const byUid = new Map(all.map((c) => [c.uid, c]));
  const replaced = new Set<string>();
  const out: ResolvedContent[] = [];
  for (const c of all) {
    if (c.overrides && byUid.has(c.overrides)) {
      replaced.add(c.overrides);
      out.push({ ...c, replaces: byUid.get(c.overrides) });
    }
  }
  for (const c of all) {
    if (replaced.has(c.uid) || (c.overrides && byUid.has(c.overrides))) continue;
    out.push(c);
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
}

/** Cria em um pacote editável uma cópia personalizada que substitui o assunto original. */
export async function customizeEntry(uid: string, targetPackageId: string): Promise<ContentRecord> {
  const db = getDb();
  const src = await db.contents.get(uid);
  if (!src) throw new PackageError('Assunto não encontrado.');
  const target = await db.packages.get(targetPackageId);
  if (!target) throw new PackageError('Pacote de destino não encontrado.');
  if (target.system !== src.system) throw new PackageError('O pacote de destino é de outro sistema.');
  const existing = await db.contents.where('packageId').equals(targetPackageId).toArray();
  const taken = new Set(existing.map((e) => e.entryId));
  let id = src.entryId;
  for (let i = 2; taken.has(id); i++) id = `${src.entryId}-${i}`;
  // Garante que a categoria exista no pacote de destino ou venha do sistema.
  return saveEntry(targetPackageId, { ...structuredClone(src.data), id, origin: 'custom', overrides: uid }, { isNew: true });
}
