/**
 * Regras ativas de um sistema: fórmulas, tabelas e recursos de todos os pacotes
 * habilitados (extensões sobrepõem o pacote base) e os assuntos visíveis.
 */
import { getDb } from '@/core/database/db';
import { systemContents, type ResolvedContent } from '@/core/packages/repository';

export interface RuleTable {
  id: string;
  title: string;
  columns: string[];
  rows: { range?: [number, number]; cells: string[] }[];
}

export interface SystemRules {
  system: string;
  formulas: Record<string, string>;
  tables: RuleTable[];
  resources: { id: string; name: string; max?: string }[];
  contents: ResolvedContent[];
  packageIds: string[];
}

export async function loadSystemRules(system: string): Promise<SystemRules> {
  const pkgs = (await getDb().packages.where('system').equals(system).toArray())
    .filter((p) => p.enabled)
    .sort((a, b) => (a.extends ? 1 : 0) - (b.extends ? 1 : 0));
  const formulas: Record<string, string> = {};
  const tables = new Map<string, RuleTable>();
  const resources = new Map<string, { id: string; name: string; max?: string }>();
  for (const p of pkgs) {
    const r = p.manifest.rules;
    if (!r) continue;
    Object.assign(formulas, r.formulas ?? {});
    for (const t of r.tables ?? []) tables.set(t.id, t as RuleTable);
    for (const res of r.resources ?? []) resources.set(res.id, res);
  }
  return {
    system,
    formulas,
    tables: [...tables.values()],
    resources: [...resources.values()],
    contents: await systemContents(system),
    packageIds: pkgs.map((p) => p.id),
  };
}

export function contentsOfType(rules: SystemRules, type: string): ResolvedContent[] {
  return rules.contents.filter((c) => c.type === type);
}

export function findContent(rules: SystemRules, uid: string | undefined): ResolvedContent | undefined {
  if (!uid) return undefined;
  return rules.contents.find((c) => c.uid === uid) ?? rules.contents.find((c) => c.replaces?.uid === uid);
}

/** Procura uma tabela pelo id, por um prefixo do id ("tabela-1-1") ou pelo início do título. */
export function findTable(rules: SystemRules, idOrPrefix: string): RuleTable | undefined {
  const p = idOrPrefix.toLowerCase();
  return (
    rules.tables.find((t) => t.id === idOrPrefix) ??
    rules.tables.find((t) => t.id.startsWith(`${p}-`)) ??
    rules.tables.find((t) => t.title.toLowerCase().startsWith(p))
  );
}

/** Converte "1.000", "–2", "+3", "T$ 10" em número (NaN se não houver número). */
export function parseNumber(text: string | undefined): number {
  if (!text) return NaN;
  const m = text.replace(/–|−/g, '-').replace(/\./g, '').replace(',', '.').match(/[-+]?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}
