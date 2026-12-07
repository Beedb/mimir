/**
 * Modelos de pacote vazios por sistema ("armário"): somente a estrutura de
 * categorias do adaptador, sem nenhum conteúdo de regras.
 */
import { createEmptyPackage } from '@/core/packages/transform';
import type { MimirPackage } from '@/core/packages/schema';
import { getSystem } from './registry';

export function systemTemplatePackage(system: string, init: { id: string; name: string; origin?: MimirPackage['origin'] }): MimirPackage {
  const adapter = getSystem(system);
  const pkg = createEmptyPackage({ ...init, system });
  pkg.categories = structuredClone(adapter?.defaultCategories ?? []);
  pkg.description = `Pacote criado a partir do modelo de estrutura do ${adapter?.name ?? system}.`;
  return pkg;
}
