import { getDb } from '@/core/database/db';
import { events } from '@/core/events/eventBus';
import { nowIso } from '@/shared/utilities/ids';
import { defaultSection, normalizeSection, SETTINGS_SECTIONS, type Settings, type SettingsSection } from './schema';

export async function loadSettings(): Promise<Settings> {
  const rows = await getDb().settings.toArray();
  const map = new Map(rows.map((r) => [r.id, r.values]));
  return Object.fromEntries(SETTINGS_SECTIONS.map((s) => [s, normalizeSection(s, map.get(s))])) as Settings;
}

export async function updateSettings<K extends SettingsSection>(section: K, patch: Partial<Settings[K]>): Promise<Settings[K]> {
  const db = getDb();
  const next = await db.transaction('rw', db.settings, async () => {
    const row = await db.settings.get(section);
    const merged = normalizeSection(section, { ...(row?.values ?? {}), ...patch });
    await db.settings.put({ id: section, values: merged as Record<string, unknown>, updatedAt: nowIso() });
    return merged;
  });
  events.emit('settings:changed', { section });
  return next;
}

export async function resetSettingsSection(section: SettingsSection): Promise<void> {
  await getDb().settings.put({ id: section, values: defaultSection(section) as Record<string, unknown>, updatedAt: nowIso() });
  events.emit('settings:changed', { section });
}

export async function recordSearch(term: string): Promise<void> {
  const t = term.trim();
  if (!t) return;
  const s = (await loadSettings()).search;
  if (!s.keepHistory || s.maxHistory === 0) return;
  const history = [t, ...s.history.filter((h) => h !== t)].slice(0, s.maxHistory);
  await updateSettings('search', { history });
}
