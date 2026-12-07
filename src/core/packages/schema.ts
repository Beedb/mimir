/**
 * Formato de pacotes do Mímir — "mimir.package", versão de formato 1.
 * Documentação completa: docs/formato-de-pacotes.md
 *
 * Pacotes são DADOS NÃO CONFIÁVEIS: tudo é validado aqui, textos são
 * sanitizados na renderização e expressões passam pelo parser controlado.
 */
import { z } from 'zod';
import { validateExpression } from '@/core/rules-engine';

export const PACKAGE_FORMAT = 'mimir.package';
export const PACKAGE_FORMAT_VERSION = 1;

/** Limites de proteção contra arquivos maliciosos ou gigantes. */
export const PACKAGE_LIMITS = {
  maxEntries: 20_000,
  maxCategories: 2_000,
  maxSectionsPerEntry: 200,
  maxSectionDepth: 4,
  maxTextLength: 200_000,
  maxImageDataUrlLength: 3_000_000,
  maxJsonBytes: 64 * 1024 * 1024,
};

const idRe = /^[a-z0-9][a-z0-9-_.]{0,119}$/;
export const zId = z.string().regex(idRe, 'Identificador deve usar letras minúsculas, números, "-", "_" ou "."');
const zText = (max = 500) => z.string().max(max);
const zLong = z.string().max(PACKAGE_LIMITS.maxTextLength);
const zSemver = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'Versão deve seguir o formato 1.0.0');

const zExpr = z
  .string()
  .max(2000)
  .superRefine((val, ctx) => {
    const err = validateExpression(val);
    if (err) ctx.addIssue({ code: 'custom', message: `Expressão inválida: ${err}` });
  });

export const zOrigin = z.enum(['official', 'custom', 'homebrew']);
export type ContentOrigin = z.infer<typeof zOrigin>;

/** Imagens: apenas data URL de imagem raster/svg ou caminho relativo; nunca javascript:. */
const zImage = z
  .string()
  .max(PACKAGE_LIMITS.maxImageDataUrlLength)
  .refine(
    (v) => /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v) || /^mimir-image:[\w-]+$/.test(v),
    'Imagem deve ser data URL base64 (png, jpg, webp, gif, svg) ou referência mimir-image:<id>',
  );

export const zSource = z.object({
  id: zId,
  title: zText(300),
  abbreviation: zText(40).optional(),
  edition: zText(120).optional(),
  publisher: zText(200).optional(),
  year: z.number().int().min(1900).max(3000).optional(),
});

export const zReference = z.object({
  source: zId,
  chapter: zText(200).optional(),
  section: zText(200).optional(),
  page: z.union([z.number().int().min(0), zText(40)]).optional(),
  edition: zText(120).optional(),
  note: zText(500).optional(),
});
export type Reference = z.infer<typeof zReference>;

export const zCategory = z.object({
  id: zId,
  name: zText(200),
  description: zText(2000).optional(),
  /** Categoria pai — somente um nível (Categoria → Subcategoria). */
  parent: zId.optional(),
  order: z.number().int().optional(),
  icon: zText(60).optional(),
  image: zImage.optional(),
});
export type Category = z.infer<typeof zCategory>;

export interface Section {
  id: string;
  title: string;
  /** Markdown. Sanitizado na exibição. */
  content?: string;
  references?: Reference[];
  sections?: Section[];
}

export const zSection: z.ZodType<Section> = z.lazy(() =>
  z.object({
    id: zId,
    title: zText(300),
    content: zLong.optional(),
    references: z.array(zReference).max(50).optional(),
    sections: z.array(zSection).max(PACKAGE_LIMITS.maxSectionsPerEntry).optional(),
  }),
);

export const zRequirement = z.object({
  id: zId.optional(),
  expr: zExpr,
  message: zText(500),
  severity: z.enum(['warning', 'invalid']).optional(),
});

export const zModifier = z.object({
  target: z.string().max(120),
  op: z.enum(['add', 'mul', 'set', 'min', 'max']),
  value: zExpr,
  condition: zExpr.optional(),
  source: zText(200).optional(),
});

export const zEffect = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('damage'), resource: zId, amount: zExpr, label: zText(200).optional() }),
  z.object({ kind: z.literal('heal'), resource: zId, amount: zExpr, label: zText(200).optional() }),
  z.object({ kind: z.literal('resource'), resource: zId, amount: zExpr, label: zText(200).optional() }),
  z.object({ kind: z.literal('addCondition'), condition: zId, label: zText(200).optional() }),
  z.object({ kind: z.literal('removeCondition'), condition: zId, label: zText(200).optional() }),
]);

export const zAction = z.object({
  id: zId,
  name: zText(200),
  requirements: z.array(zRequirement).max(50).optional(),
  costs: z.array(z.object({ resource: zId, amount: zExpr })).max(20).optional(),
  rolls: z.array(z.object({ id: zId, label: zText(200).optional(), expr: zExpr })).max(20).optional(),
  effects: z.array(zEffect).max(50).optional(),
  confirm: z.boolean().optional(),
});

export const zProgressionStep = z.object({
  level: z.number().int().min(0).max(100),
  /** Assuntos concedidos neste nível (ids de entradas, podendo ser "pacote:entrada"). */
  grants: z.array(z.string().max(250)).max(100).optional(),
  /** Valores numéricos ou expressões definidos no nível. */
  values: z.record(z.string().max(120), z.union([z.number(), zExpr])).optional(),
  choices: z
    .array(
      z.object({
        id: zId,
        label: zText(300),
        count: z.number().int().min(1).max(50),
        /** Categoria ou tipo de entrada de onde vêm as opções. */
        from: z.object({ category: zId.optional(), type: zId.optional(), entries: z.array(z.string().max(250)).optional() }),
      }),
    )
    .max(50)
    .optional(),
  note: zText(1000).optional(),
});

export const zMechanics = z.object({
  /** Campos estruturados do tipo de conteúdo (definidos pelo adaptador do sistema). */
  fields: z.record(z.string().max(120), z.union([z.string().max(5000), z.number(), z.boolean(), z.array(z.string().max(500)).max(200)])).optional(),
  requirements: z.array(zRequirement).max(100).optional(),
  modifiers: z.array(zModifier).max(200).optional(),
  formulas: z.record(z.string().max(120), zExpr).optional(),
  actions: z.array(zAction).max(100).optional(),
  progression: z.array(zProgressionStep).max(101).optional(),
});
export type Mechanics = z.infer<typeof zMechanics>;

export const zEntry = z.object({
  id: zId,
  /** Tipo de conteúdo (ex.: "classe", "magia"), definido pelo adaptador do sistema. */
  type: zId,
  title: zText(300),
  summary: zText(2000).optional(),
  category: zId,
  image: zImage.optional(),
  tags: z.array(zText(60)).max(30).optional(),
  origin: zOrigin.optional(),
  /** Substitui uma entrada de outro pacote ("pacote:entrada") — usado por extensões. */
  overrides: z.string().max(250).optional(),
  sections: z.array(zSection).max(PACKAGE_LIMITS.maxSectionsPerEntry).default([]),
  references: z.array(zReference).max(100).optional(),
  mechanics: zMechanics.optional(),
  order: z.number().int().optional(),
});
export type Entry = z.infer<typeof zEntry>;

export const zTable = z.object({
  id: zId,
  title: zText(300),
  /** Expressão de rolagem para tabelas aleatórias (ex.: "1d20"). */
  roll: zExpr.optional(),
  columns: z.array(zText(120)).min(1).max(30),
  rows: z
    .array(
      z.object({
        range: z.tuple([z.number().int(), z.number().int()]).optional(),
        cells: z.array(z.string().max(2000)).max(30),
      }),
    )
    .max(2000),
  references: z.array(zReference).max(20).optional(),
});

export const zPackage = z.object({
  format: z.literal(PACKAGE_FORMAT),
  formatVersion: z.literal(PACKAGE_FORMAT_VERSION),
  id: zId,
  name: zText(200),
  /** Id do sistema (ex.: "tormenta20"). */
  system: zId,
  version: zSemver,
  origin: zOrigin,
  description: zText(5000).optional(),
  authors: z.array(zText(200)).max(50).optional(),
  license: zText(500).optional(),
  /** Pacotes de que este depende (ex.: suplementos dependem do básico). */
  dependencies: z.array(z.object({ id: zId, minVersion: zSemver.optional() })).max(50).optional(),
  /** Quando presente, o pacote é uma extensão de outro. */
  extends: zId.optional(),
  sources: z.array(zSource).max(500).default([]),
  categories: z.array(zCategory).max(PACKAGE_LIMITS.maxCategories).default([]),
  /** Categorias de outros pacotes que esta extensão oculta. */
  removeCategories: z.array(zId).max(500).optional(),
  entries: z.array(zEntry).max(PACKAGE_LIMITS.maxEntries).default([]),
  rules: z
    .object({
      formulas: z.record(z.string().max(120), zExpr).optional(),
      modifiers: z.array(zModifier).max(500).optional(),
      tables: z.array(zTable).max(500).optional(),
      resources: z.array(z.object({ id: zId, name: zText(120), max: zExpr.optional() })).max(50).optional(),
    })
    .optional(),
  createdAt: z.string().max(40).optional(),
  updatedAt: z.string().max(40).optional(),
});

export type MimirPackage = z.infer<typeof zPackage>;
export type PackageInput = z.input<typeof zPackage>;
