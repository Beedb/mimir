import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { loadSystemRules, type SystemRules } from '@/core/characters/systemRules';
import { getDb } from '@/core/database/db';

const KEY = 'mimir.gm.system';

/** Sistema escolhido nas ferramentas do mestre (lembrado entre visitas). */
export function useGmSystemState(): [string, (s: string) => void] {
  const [system, setSystem] = useState(() => localStorage.getItem(KEY) ?? 'tormenta20');
  const set = useCallback((s: string) => {
    localStorage.setItem(KEY, s);
    setSystem(s);
  }, []);
  return [system, set];
}

/** Sistemas com pacotes instalados (para o seletor). */
export function useInstalledSystems(): string[] | undefined {
  return useLiveQuery(async () => [...new Set((await getDb().packages.toArray()).filter((p) => p.enabled).map((p) => p.system))].sort(), []);
}

export interface GmCtx {
  system: string;
  rules: SystemRules | undefined;
}

export function useGm(): GmCtx {
  return useOutletContext<GmCtx>();
}

export function useSystemRules(system: string): SystemRules | undefined {
  return useLiveQuery(() => loadSystemRules(system), [system]);
}
