/**
 * Disponibiliza as configurações para a interface e aplica preferências
 * visuais (tema, densidade, escala de fonte...) no elemento raiz.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { getDb } from '@/core/database/db';
import { defaultSettings, normalizeSection, SETTINGS_SECTIONS, type Settings, type SettingsSection } from '@/core/settings/schema';
import { updateSettings } from '@/core/settings/service';

interface SettingsCtx {
  settings: Settings;
  loaded: boolean;
  update: <K extends SettingsSection>(section: K, patch: Partial<Settings[K]>) => Promise<Settings[K]>;
}

const Ctx = createContext<SettingsCtx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const rows = useLiveQuery(() => getDb().settings.toArray(), []);
  const settings: Settings = rows
    ? (Object.fromEntries(SETTINGS_SECTIONS.map((sec) => [sec, normalizeSection(sec, rows.find((r) => r.id === sec)?.values)])) as Settings)
    : defaultSettings();

  const g = settings.general;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = g.theme;
    root.dataset.density = g.density;
    root.dataset.cardSize = g.cardSize;
    root.dataset.contrast = g.highContrast ? 'alto' : 'normal';
    root.dataset.motion = g.reduceMotion ? 'reduzido' : 'normal';
    root.style.setProperty('--font-scale', String(g.fontScale));
    root.lang = g.language;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', g.theme === 'pergaminho' ? '#f2ecdf' : '#161312');
  }, [g.theme, g.density, g.cardSize, g.highContrast, g.reduceMotion, g.fontScale, g.language]);

  return <Ctx.Provider value={{ settings, loaded: !!rows, update: updateSettings }}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSettings deve ser usado dentro de SettingsProvider');
  return ctx;
}
