/**
 * Comparação entre versões de pacotes e aplicação seletiva de alterações.
 * Cada alteração pode ser aceita ou rejeitada individualmente.
 */
import { canonicalJson } from '@/shared/utilities/canonical';
import type { Category, Entry, MimirPackage } from './schema';

export type ChangeKind = 'added' | 'removed' | 'modified';
export type ChangeScope = 'entry' | 'category' | 'source' | 'rules' | 'metadata';

export interface PackageChange {
  /** Identificador estável da alteração (escopo:id). */
  key: string;
  scope: ChangeScope;
  kind: ChangeKind;
  id: string;
  label: string;
  before?: unknown;
  after?: unknown;
  /** Campos alterados (para entradas/categorias). */
  fields?: string[];
  /** A entrada local foi personalizada pelo usuário — rejeitar por padrão. */
  conflictsWithLocal?: boolean;
}

export interface PackageDiff {
  fromVersion: string;
  toVersion: string;
  changes: PackageChange[];
  summary: Record<ChangeKind, number>;
}

function byId<T extends { id: string }>(list: T[]): Map<string, T> {
  return new Map(list.map((x) => [x.id, x]));
}

function changedFields(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => canonicalJson(a[k]) !== canonicalJson(b[k]));
}

function diffList<T extends { id: string }>(
  scope: ChangeScope,
  before: T[],
  after: T[],
  label: (x: T) => string,
  locallyModified: Set<string>,
): PackageChange[] {
  const out: PackageChange[] = [];
  const a = byId(before);
  const b = byId(after);
  for (const [id, item] of b) {
    const old = a.get(id);
    if (!old) out.push({ key: `${scope}:${id}`, scope, kind: 'added', id, label: label(item), after: item });
    else {
      const fields = changedFields(old as Record<string, unknown>, item as Record<string, unknown>);
      if (fields.length) {
        out.push({
          key: `${scope}:${id}`,
          scope,
          kind: 'modified',
          id,
          label: label(item),
          before: old,
          after: item,
          fields,
          conflictsWithLocal: locallyModified.has(id) || undefined,
        });
      }
    }
  }
  for (const [id, item] of a) {
    if (!b.has(id)) {
      out.push({
        key: `${scope}:${id}`,
        scope,
        kind: 'removed',
        id,
        label: label(item),
        before: item,
        conflictsWithLocal: locallyModified.has(id) || undefined,
      });
    }
  }
  return out;
}

const META_FIELDS = ['name', 'description', 'authors', 'license', 'dependencies', 'extends', 'removeCategories', 'origin'] as const;

export function diffPackages(
  current: MimirPackage,
  incoming: MimirPackage,
  opts: { locallyModifiedEntries?: Iterable<string> } = {},
): PackageDiff {
  const local = new Set(opts.locallyModifiedEntries ?? []);
  const changes: PackageChange[] = [
    ...diffList<Entry>('entry', current.entries, incoming.entries, (e) => e.title, local),
    ...diffList<Category>('category', current.categories, incoming.categories, (c) => c.name, new Set()),
    ...diffList('source', current.sources, incoming.sources, (s) => s.title, new Set()),
  ];
  const metaFields = META_FIELDS.filter((f) => canonicalJson(current[f]) !== canonicalJson(incoming[f]));
  if (metaFields.length) {
    changes.push({
      key: 'metadata:package',
      scope: 'metadata',
      kind: 'modified',
      id: 'package',
      label: 'Informações do pacote',
      fields: [...metaFields],
      before: Object.fromEntries(metaFields.map((f) => [f, current[f]])),
      after: Object.fromEntries(metaFields.map((f) => [f, incoming[f]])),
    });
  }
  if (canonicalJson(current.rules) !== canonicalJson(incoming.rules)) {
    changes.push({
      key: 'rules:package',
      scope: 'rules',
      kind: current.rules ? (incoming.rules ? 'modified' : 'removed') : 'added',
      id: 'rules',
      label: 'Regras gerais (fórmulas, tabelas, recursos)',
      before: current.rules,
      after: incoming.rules,
    });
  }
  const summary = { added: 0, removed: 0, modified: 0 } as Record<ChangeKind, number>;
  for (const c of changes) summary[c.kind]++;
  return { fromVersion: current.version, toVersion: incoming.version, changes, summary };
}

/** Decisões padrão: aceitar tudo, exceto o que conflita com personalizações locais. */
export function defaultDecisions(diff: PackageDiff): Record<string, boolean> {
  return Object.fromEntries(diff.changes.map((c) => [c.key, !c.conflictsWithLocal]));
}

/**
 * Produz o pacote resultante aplicando somente as alterações aceitas.
 * Alterações rejeitadas preservam o estado atual.
 */
export function applyDecisions(
  current: MimirPackage,
  incoming: MimirPackage,
  diff: PackageDiff,
  decisions: Record<string, boolean>,
): MimirPackage {
  const accepted = (key: string) => decisions[key] !== false;
  const merge = <T extends { id: string }>(scope: ChangeScope, before: T[], after: T[]): T[] => {
    const afterMap = byId(after);
    const result: T[] = [];
    const seen = new Set<string>();
    // Mantém a ordem da nova versão para itens aceitos.
    for (const item of after) {
      const change = diff.changes.find((c) => c.key === `${scope}:${item.id}`);
      if (!change) {
        result.push(item);
      } else if (change.kind === 'added') {
        if (accepted(change.key)) result.push(item);
      } else if (change.kind === 'modified') {
        result.push(accepted(change.key) ? item : (change.before as T));
      }
      seen.add(item.id);
    }
    for (const item of before) {
      if (seen.has(item.id) || afterMap.has(item.id)) continue;
      const change = diff.changes.find((c) => c.key === `${scope}:${item.id}`);
      if (change?.kind === 'removed' && !accepted(change.key)) result.push(item);
    }
    return result;
  };

  const base: MimirPackage = { ...incoming };
  const meta = diff.changes.find((c) => c.key === 'metadata:package');
  if (meta && !accepted(meta.key)) {
    for (const f of meta.fields ?? []) (base as Record<string, unknown>)[f] = (current as Record<string, unknown>)[f];
  }
  const rules = diff.changes.find((c) => c.key === 'rules:package');
  if (rules && !accepted(rules.key)) base.rules = current.rules;

  base.entries = merge('entry', current.entries, incoming.entries);
  base.categories = merge('category', current.categories, incoming.categories);
  base.sources = merge('source', current.sources, incoming.sources);
  return base;
}

/** Compara versões semânticas. Retorna -1, 0 ou 1. */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) => {
    const [core = '', pre] = v.split('-', 2);
    return { nums: core.split('.').map((n) => Number(n) || 0), pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa.nums[i] ?? 0) - (pb.nums[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  if (pa.pre && !pb.pre) return -1;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && pb.pre) return pa.pre < pb.pre ? -1 : pa.pre > pb.pre ? 1 : 0;
  return 0;
}

export function bumpVersion(v: string, part: 'major' | 'minor' | 'patch' = 'patch'): string {
  const [maj = 0, min = 0, pat = 0] = v.split('-')[0]!.split('.').map(Number);
  if (part === 'major') return `${maj + 1}.0.0`;
  if (part === 'minor') return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}
