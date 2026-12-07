/**
 * Operações puras sobre pacotes: criar, duplicar, combinar, criar extensão.
 */
import { PACKAGE_FORMAT, PACKAGE_FORMAT_VERSION, type ContentOrigin, type MimirPackage } from './schema';

export function slugify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'item'
  );
}

export function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  for (let i = 2; ; i++) {
    const id = `${base}-${i}`;
    if (!set.has(id)) return id;
  }
}

export function createEmptyPackage(init: {
  id: string;
  name: string;
  system: string;
  origin?: ContentOrigin;
  description?: string;
}): MimirPackage {
  const now = new Date().toISOString();
  return {
    format: PACKAGE_FORMAT,
    formatVersion: PACKAGE_FORMAT_VERSION,
    id: init.id,
    name: init.name,
    system: init.system,
    version: '0.1.0',
    origin: init.origin ?? 'custom',
    description: init.description,
    sources: [],
    categories: [],
    entries: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Cópia independente — sempre personalizada (nunca "oficial"). */
export function duplicatePackage(pkg: MimirPackage, newId: string, newName: string): MimirPackage {
  const copy = structuredClone(pkg);
  const now = new Date().toISOString();
  return {
    ...copy,
    id: newId,
    name: newName,
    version: '0.1.0',
    origin: pkg.origin === 'official' ? 'custom' : pkg.origin,
    entries: copy.entries.map((e) => ({ ...e, origin: e.origin === 'official' || pkg.origin === 'official' ? 'custom' : e.origin })),
    description: `${pkg.description ? pkg.description + '\n\n' : ''}Cópia de ${pkg.name} (${pkg.id} v${pkg.version}).`,
    createdAt: now,
    updatedAt: now,
  };
}

/** Extensão vazia de um pacote: adiciona, remove ou sobrescreve conteúdo sem tocar no original. */
export function createExtension(base: MimirPackage, id: string, name: string): MimirPackage {
  const pkg = createEmptyPackage({ id, name, system: base.system, origin: 'homebrew' });
  return {
    ...pkg,
    extends: base.id,
    dependencies: [{ id: base.id, minVersion: base.version }],
    sources: [],
  };
}

export interface CombineReport {
  renamedEntries: { from: string; to: string; package: string }[];
  mergedCategories: string[];
}

/**
 * Combina vários pacotes do mesmo sistema em um novo pacote personalizado.
 * Categorias com o mesmo id são unificadas; assuntos com ids repetidos são renomeados.
 */
export function combinePackages(
  packages: MimirPackage[],
  init: { id: string; name: string },
): { pkg: MimirPackage; report: CombineReport } {
  if (packages.length < 2) throw new Error('Selecione ao menos dois pacotes para combinar.');
  const system = packages[0]!.system;
  if (packages.some((p) => p.system !== system)) {
    throw new Error('Não é possível combinar pacotes de sistemas diferentes.');
  }
  const pkg = createEmptyPackage({ ...init, system, origin: 'custom' });
  pkg.description = `Combinação de: ${packages.map((p) => `${p.name} (v${p.version})`).join(', ')}.`;
  const report: CombineReport = { renamedEntries: [], mergedCategories: [] };
  const catIds = new Set<string>();
  const entryIds = new Set<string>();
  const sourceIds = new Set<string>();
  for (const p of packages) {
    for (const s of p.sources) {
      if (!sourceIds.has(s.id)) {
        sourceIds.add(s.id);
        pkg.sources.push(structuredClone(s));
      }
    }
    for (const c of p.categories) {
      if (catIds.has(c.id)) report.mergedCategories.push(c.id);
      else {
        catIds.add(c.id);
        pkg.categories.push(structuredClone(c));
      }
    }
    for (const e of p.entries) {
      const id = uniqueId(e.id, entryIds);
      if (id !== e.id) report.renamedEntries.push({ from: e.id, to: id, package: p.id });
      entryIds.add(id);
      pkg.entries.push({ ...structuredClone(e), id, origin: e.origin ?? (p.origin === 'official' ? 'custom' : p.origin) });
    }
    if (p.rules) {
      pkg.rules ??= {};
      pkg.rules.formulas = { ...pkg.rules.formulas, ...p.rules.formulas };
      pkg.rules.modifiers = [...(pkg.rules.modifiers ?? []), ...(p.rules.modifiers ?? [])];
      pkg.rules.tables = [...(pkg.rules.tables ?? []), ...(p.rules.tables ?? [])];
      pkg.rules.resources = [...(pkg.rules.resources ?? []), ...(p.rules.resources ?? [])];
    }
  }
  return { pkg, report };
}
