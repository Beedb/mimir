/**
 * Validação de pacotes: estrutura (zod) + coerência semântica.
 * Sempre trate o resultado de JSON importado como não confiável.
 */
import { PACKAGE_LIMITS, zPackage, type MimirPackage, type Section } from './schema';

export interface PackageValidation {
  ok: boolean;
  pkg?: MimirPackage;
  errors: string[];
  warnings: string[];
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** JSON.parse seguro: limite de tamanho e rejeição de chaves perigosas. */
export function safeJsonParse(text: string, maxBytes = PACKAGE_LIMITS.maxJsonBytes): unknown {
  if (text.length > maxBytes) throw new Error(`Arquivo excede o limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  return JSON.parse(text, (key, value) => {
    if (FORBIDDEN_KEYS.has(key)) throw new Error(`Chave proibida no JSON: "${key}".`);
    return value;
  });
}

function sectionDepth(sections: Section[] | undefined, depth = 1): number {
  if (!sections?.length) return depth - 1;
  return Math.max(...sections.map((s) => sectionDepth(s.sections, depth + 1)));
}

function collectSectionIds(sections: Section[] | undefined, out: string[] = []): string[] {
  for (const s of sections ?? []) {
    out.push(s.id);
    collectSectionIds(s.sections, out);
  }
  return out;
}

function dupes(ids: string[]): string[] {
  const seen = new Set<string>();
  const d = new Set<string>();
  for (const id of ids) (seen.has(id) ? d : seen).add(id);
  return [...d];
}

export interface ValidateOptions {
  /** Ids de categorias disponíveis em pacotes já instalados do mesmo sistema. */
  knownCategories?: Iterable<string>;
  /** Ids de sistemas suportados pelo aplicativo. */
  knownSystems?: Iterable<string>;
  /** Tipos de conteúdo aceitos pelo adaptador do sistema. */
  knownTypes?: Iterable<string>;
}

export function validatePackage(raw: unknown, opts: ValidateOptions = {}): PackageValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (raw && typeof raw === 'object' && 'format' in raw && (raw as { format: unknown }).format !== 'mimir.package') {
    return { ok: false, errors: ['O arquivo não é um pacote do Mímir (campo "format" diferente de "mimir.package").'], warnings };
  }

  const parsed = zPackage.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 50)) {
      errors.push(`${issue.path.length ? issue.path.join('.') : '(raiz)'}: ${issue.message}`);
    }
    if (parsed.error.issues.length > 50) errors.push(`… e mais ${parsed.error.issues.length - 50} problemas.`);
    return { ok: false, errors, warnings };
  }
  const pkg = parsed.data;

  const systems = opts.knownSystems ? new Set(opts.knownSystems) : null;
  if (systems && !systems.has(pkg.system)) {
    warnings.push(`O sistema "${pkg.system}" não possui adaptador instalado. O conteúdo poderá ser consultado, mas sem automações específicas.`);
  }

  // Categorias
  const catIds = pkg.categories.map((c) => c.id);
  for (const d of dupes(catIds)) errors.push(`Categoria duplicada: "${d}".`);
  const known = new Set([...catIds, ...(opts.knownCategories ?? [])]);
  const catMap = new Map(pkg.categories.map((c) => [c.id, c]));
  for (const c of pkg.categories) {
    if (!c.parent) continue;
    if (c.parent === c.id) errors.push(`Categoria "${c.id}" não pode ser pai de si mesma.`);
    const parent = catMap.get(c.parent);
    if (!parent && !known.has(c.parent)) {
      warnings.push(`Categoria "${c.id}" referencia pai inexistente "${c.parent}".`);
    }
    if (parent?.parent) {
      errors.push(`Categoria "${c.id}" excede a hierarquia de três níveis (categoria → subcategoria → assunto).`);
    }
  }

  // Fontes
  const sourceIds = new Set(pkg.sources.map((s) => s.id));
  for (const d of dupes(pkg.sources.map((s) => s.id))) errors.push(`Fonte duplicada: "${d}".`);

  // Entradas
  const types = opts.knownTypes ? new Set(opts.knownTypes) : null;
  for (const d of dupes(pkg.entries.map((e) => e.id))) errors.push(`Assunto duplicado: "${d}".`);
  for (const e of pkg.entries) {
    if (!known.has(e.category)) {
      if (pkg.extends || pkg.dependencies?.length) {
        warnings.push(`Assunto "${e.id}" usa a categoria "${e.category}", que deverá vir do pacote base.`);
      } else errors.push(`Assunto "${e.id}" usa a categoria inexistente "${e.category}".`);
    }
    if (types && !types.has(e.type)) warnings.push(`Assunto "${e.id}" tem tipo "${e.type}" não reconhecido pelo sistema.`);
    if (sectionDepth(e.sections) > PACKAGE_LIMITS.maxSectionDepth) {
      errors.push(`Assunto "${e.id}" tem seções aninhadas além de ${PACKAGE_LIMITS.maxSectionDepth} níveis.`);
    }
    for (const d of dupes(collectSectionIds(e.sections))) errors.push(`Assunto "${e.id}" tem seção duplicada "${d}".`);
    const refs = [...(e.references ?? []), ...flattenSectionRefs(e.sections)];
    for (const r of refs) {
      if (!sourceIds.has(r.source)) warnings.push(`Assunto "${e.id}" cita fonte não declarada "${r.source}".`);
    }
    if (e.origin === 'official' && pkg.origin !== 'official') {
      warnings.push(`Assunto "${e.id}" se declara oficial dentro de um pacote não oficial.`);
    }
  }

  if (pkg.extends === pkg.id) errors.push('Um pacote não pode estender a si mesmo.');

  return { ok: errors.length === 0, pkg: errors.length === 0 ? pkg : undefined, errors, warnings: dedupe(warnings) };
}

function flattenSectionRefs(sections: Section[] | undefined): { source: string }[] {
  const out: { source: string }[] = [];
  for (const s of sections ?? []) {
    out.push(...(s.references ?? []));
    out.push(...flattenSectionRefs(s.sections));
  }
  return out;
}

function dedupe(list: string[]): string[] {
  return [...new Set(list)].slice(0, 200);
}
