/**
 * NPCs e inimigos: biblioteca pessoal e os de cada campanha.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import { listCampaigns } from '@/core/campaigns/repository';
import type { NpcKind } from '@/core/npcs/types';
import { Field, PageHeader, Select, Tabs, uiStyles } from '@/shared/components/uiAll';
import { NpcList } from './components/NpcList';

export function NpcsPage() {
  const [params, setParams] = useSearchParams();
  const kind = (params.get('tipo') === 'inimigo' ? 'inimigo' : 'npc') as NpcKind;
  const scope = params.get('onde') ?? 'todos';
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set(k, v);
        return n;
      },
      { replace: true },
    );
  const campaign = campaigns?.find((c) => c.id === scope);
  const campaignId = scope === 'todos' ? undefined : scope === 'biblioteca' ? null : scope;

  return (
    <>
      <PageHeader
        eyebrow="Mestre"
        title="NPCs e inimigos"
        subtitle="Biblioteca pessoal e personagens do mestre de cada campanha. Fichas simples ou avançadas, cópias independentes ou vínculos com o original (outro NPC ou assunto de pacote)."
      />
      <div className={uiStyles.row} style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 'var(--space-3)' }}>
        <Tabs<NpcKind>
          value={kind}
          onChange={(v) => set('tipo', v)}
          items={[
            { id: 'npc', label: 'NPCs' },
            { id: 'inimigo', label: 'Inimigos' },
          ]}
        />
        <Field label="Mostrar" htmlFor="npc-scope">
          <Select id="npc-scope" value={scope} onChange={(e) => set('onde', e.target.value)}>
            <option value="todos">Todos</option>
            <option value="biblioteca">Biblioteca pessoal</option>
            {(campaigns ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                Campanha: {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <NpcList key={`${kind}-${scope}`} kind={kind} campaignId={campaignId} system={campaign?.system} showScope={scope === 'todos'} />
    </>
  );
}
