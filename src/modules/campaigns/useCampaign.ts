/**
 * Dados reativos de uma campanha (campanha, sessões, personagens, NPCs e preparações).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback } from 'react';
import { getCampaign, listSessions, saveCampaign } from '@/core/campaigns/repository';
import type { CampaignRecord, SessionRecord } from '@/core/campaigns/types';
import { listCharacters } from '@/core/characters/repository';
import type { CharacterRecord } from '@/core/characters/types';
import { listPreps } from '@/core/gm/repository';
import type { PreparationRecord } from '@/core/gm/types';
import { notify } from '@/core/notifications/notify';
import { listNpcs } from '@/core/npcs/repository';
import type { NpcRecord } from '@/core/npcs/types';

export interface CampaignData {
  campaign: CampaignRecord;
  sessions: SessionRecord[];
  /** Fichas vinculadas (characters.campaignId). */
  characters: CharacterRecord[];
  /** Todas as fichas (para vincular/transferir). */
  allCharacters: CharacterRecord[];
  npcs: NpcRecord[];
  preps: PreparationRecord[];
}

export interface CampaignCtx extends CampaignData {
  update: (patch: Partial<CampaignRecord>, summary: string, action?: string) => Promise<CampaignRecord | undefined>;
}

export function useCampaign(id: string | undefined): { data: CampaignData | null | undefined; update: CampaignCtx['update'] } {
  const data = useLiveQuery(async (): Promise<CampaignData | null> => {
    if (!id) return null;
    const campaign = await getCampaign(id);
    if (!campaign) return null;
    const [sessions, allCharacters, npcs, preps] = await Promise.all([listSessions(id), listCharacters(), listNpcs({ campaignId: id }), listPreps(id)]);
    return { campaign, sessions, allCharacters, characters: allCharacters.filter((c) => c.campaignId === id), npcs, preps };
  }, [id]);

  const update = useCallback<CampaignCtx['update']>(
    async (patch, summary, action) => {
      const current = id ? await getCampaign(id) : undefined;
      if (!current) return undefined;
      try {
        return await saveCampaign({ ...current, ...patch }, summary, action);
      } catch (e) {
        notify.error('Não foi possível salvar a campanha.', (e as Error).message);
        return undefined;
      }
    },
    [id],
  );
  return { data, update };
}
