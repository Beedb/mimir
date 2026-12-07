import { useLiveQuery } from 'dexie-react-hooks';
import { getContent, type ResolvedContent } from '@/core/packages/repository';
import { resolveNpc, type NpcDraft } from '@/core/npcs/repository';
import type { NpcRecord } from '@/core/npcs/types';
import { creatureOf, entryTypeOf } from '@/systems/registry';
import type { FieldDef } from '@/systems/types';

/** Campos de estatísticas da ficha avançada: os do tipo de criatura do adaptador do sistema. */
export function statFields(system: string): FieldDef[] {
  return entryTypeOf(system, creatureOf(system).type)?.fields ?? [];
}

/** Tipo de conteúdo de pacote usado para importar inimigos/NPCs (o do adaptador). */
export const creatureType = (system: string) => creatureOf(system).type;

export async function contentResolver(uid: string): Promise<ResolvedContent | undefined> {
  return getContent(uid);
}

/** Dados efetivos (vínculos exibem o original). */
export function useResolvedNpcs(list: NpcRecord[] | undefined): Map<string, { npc: NpcDraft; broken: boolean }> | undefined {
  return useLiveQuery(async () => {
    if (!list) return undefined;
    const out = new Map<string, { npc: NpcDraft; broken: boolean }>();
    for (const n of list) out.set(n.id, await resolveNpc(n, contentResolver, statFields(n.system).map((f) => f.key)));
    return out;
  }, [list]);
}
