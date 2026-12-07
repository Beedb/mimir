import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useSettings } from '@/app/providers/SettingsProvider';
import { loadSystemRules, type SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord } from '@/core/characters/types';
import { resolveSystem } from '@/systems/registry';
import type { ComputedSheet } from '@/systems/types';

/** Regras ativas do sistema, atualizadas quando pacotes mudam. */
export function useSystemRules(system: string | undefined): SystemRules | undefined {
  return useLiveQuery(() => (system ? loadSystemRules(system) : undefined), [system]);
}

export function useComputedSheet(c: CharacterRecord | undefined, rules: SystemRules | undefined): ComputedSheet | null {
  const { settings } = useSettings();
  const missing = settings.rules.missingVariables;
  return useMemo(() => {
    if (!c || !rules) return null;
    const support = resolveSystem(c.system).character;
    if (!support) return null;
    return support.computeSheet(c, rules, { missing });
  }, [c, rules, missing]);
}

export function signed(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return n >= 0 ? `+${n}` : `${n}`.replace('-', '–');
}
