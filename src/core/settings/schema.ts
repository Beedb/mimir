/**
 * Configurações do Mímir: seções, valores padrão e validação.
 * Salvas automaticamente; cada seção pode ser restaurada individualmente.
 */
import { z } from 'zod';

export const settingsSchema = {
  general: z.object({
    userName: z.string().max(80).default(''),
    theme: z.enum(['noite', 'carmesim', 'pergaminho']).default('pergaminho'),
    density: z.enum(['compacta', 'confortavel', 'espacosa']).default('confortavel'),
    cardSize: z.enum(['pequeno', 'medio', 'grande']).default('medio'),
    sidebarCollapsed: z.boolean().default(false),
    language: z.enum(['pt-BR']).default('pt-BR'),
    fontScale: z.number().min(0.85).max(1.3).default(1),
    reduceMotion: z.boolean().default(false),
    highContrast: z.boolean().default(false),
    bannerImage: z.string().max(3_000_000).optional(),
  }),
  search: z.object({
    keepHistory: z.boolean().default(true),
    maxHistory: z.number().int().min(0).max(100).default(20),
    history: z.array(z.string().max(200)).max(100).default([]),
    searchInContent: z.boolean().default(true),
  }),
  files: z.object({
    largeFileWarningMB: z.number().min(1).max(2000).default(25),
    compressImages: z.boolean().default(false),
    maxImageDimension: z.number().int().min(256).max(8192).default(2048),
    importReview: z.boolean().default(true),
    exportPretty: z.boolean().default(true),
  }),
  storage: z.object({
    persistRequested: z.boolean().default(false),
    backupBeforeRestore: z.boolean().default(true),
    historyLimit: z.number().int().min(50).max(10000).default(1000),
  }),
  rules: z.object({
    showReferences: z.boolean().default(true),
    showOriginBadges: z.boolean().default(true),
    defaultEditor: z.enum(['simples', 'estruturado']).default('simples'),
    tocOpen: z.boolean().default(true),
    missingVariables: z.enum(['error', 'zero']).default('error'),
  }),
  documents: z.object({
    readerTheme: z.enum(['escuro', 'claro', 'sepia']).default('escuro'),
    fontSize: z.number().min(12).max(28).default(17),
    lineHeight: z.number().min(1.2).max(2.2).default(1.65),
    rememberPosition: z.boolean().default(true),
  }),
};

export type SettingsSection = keyof typeof settingsSchema;
export type Settings = { [K in SettingsSection]: z.infer<(typeof settingsSchema)[K]> };

export const SETTINGS_SECTIONS = Object.keys(settingsSchema) as SettingsSection[];

export function defaultSection<K extends SettingsSection>(section: K): Settings[K] {
  return settingsSchema[section].parse({}) as Settings[K];
}

export function defaultSettings(): Settings {
  return Object.fromEntries(SETTINGS_SECTIONS.map((s) => [s, defaultSection(s)])) as Settings;
}

/** Mescla valores salvos com padrões; valores inválidos voltam ao padrão. */
export function normalizeSection<K extends SettingsSection>(section: K, values: unknown): Settings[K] {
  const schema = settingsSchema[section];
  const parsed = schema.safeParse(values ?? {});
  if (parsed.success) return parsed.data as Settings[K];
  // Remove campos inválidos um a um, preservando os válidos.
  const base = defaultSection(section) as Record<string, unknown>;
  const input = (values && typeof values === 'object' ? values : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(input)) {
    const attempt = schema.safeParse({ ...base, [k]: v });
    if (attempt.success) base[k] = v;
  }
  return base as Settings[K];
}
