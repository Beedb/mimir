import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '@/core/database/db';
import { systemCategories, systemContents, isPackageEditable, type ResolvedContent, type SystemCategory } from '@/core/packages/repository';
import type { PackageRecord } from '@/core/database/types';

export interface SystemLibrary {
  categories: SystemCategory[];
  contents: ResolvedContent[];
  packages: PackageRecord[];
  editablePackages: PackageRecord[];
  countByCategory: Map<string, number>;
}

/** Dados vivos de um sistema: categorias unificadas, assuntos resolvidos e pacotes. */
export function useSystemLibrary(systemId: string): SystemLibrary | undefined {
  return useLiveQuery(async () => {
    const [categories, contents, packages] = await Promise.all([
      systemCategories(systemId),
      systemContents(systemId),
      getDb().packages.where('system').equals(systemId).toArray(),
    ]);
    const countByCategory = new Map<string, number>();
    const parentOf = new Map(categories.map((c) => [c.id, c.parent]));
    for (const c of contents) {
      countByCategory.set(c.category, (countByCategory.get(c.category) ?? 0) + 1);
      const parent = parentOf.get(c.category);
      if (parent) countByCategory.set(parent, (countByCategory.get(parent) ?? 0) + 1);
    }
    return {
      categories,
      contents,
      packages,
      editablePackages: packages.filter((p) => isPackageEditable(p)),
      countByCategory,
    };
  }, [systemId]);
}
