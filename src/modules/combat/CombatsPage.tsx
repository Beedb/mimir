/**
 * Lista de combates (por campanha ou avulsos) e criação de um novo.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { listCampaigns } from '@/core/campaigns/repository';
import { listCombats, newCombat, saveCombat } from '@/core/combat/repository';
import { COMBAT_STATUS_LABEL, INITIATIVE_MODE_LABEL, type CombatStatus, type InitiativeMode } from '@/core/combat/types';
import { notify } from '@/core/notifications/notify';
import { listSystems, resolveSystem } from '@/systems/registry';
import { Badge, Button, Dialog, EmptyState, Field, PageHeader, Select, TextInput } from '@/shared/components/uiAll';
import s from './combat.module.css';

const TONE: Record<CombatStatus, 'accent' | 'valid' | 'default'> = { ativo: 'accent', preparando: 'default', encerrado: 'valid' };

export function CombatsPage() {
  const [params, setParams] = useSearchParams();
  const scope = params.get('campanha') ?? '';
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const combats = useLiveQuery(() => listCombats(scope ? { campaignId: scope } : {}), [scope]);
  const [creating, setCreating] = useState(params.get('novo') === '1');

  return (
    <>
      <PageHeader
        eyebrow="Mestre"
        title="Combate"
        subtitle="Iniciativa, turnos e rodadas; PV e outros recursos; condições e efeitos com duração. Sem mapa (VTT): a cena é sua."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            Novo combate
          </Button>
        }
      />
      <div className={s.toolbar}>
        <Field label="Campanha" htmlFor="cb-scope">
          <Select id="cb-scope" value={scope} onChange={(e) => setParams(e.target.value ? { campanha: e.target.value } : {}, { replace: true })}>
            <option value="">Todos os combates</option>
            {(campaigns ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {combats && !combats.length && (
        <EmptyState icon="swords" title="Nenhum combate ainda" actions={<Button icon="plus" onClick={() => setCreating(true)}>Novo combate</Button>}>
          Crie um combate e adicione personagens, NPCs, criaturas dos pacotes ou combatentes avulsos.
        </EmptyState>
      )}
      <div className={s.grid}>
        {(combats ?? []).map((c) => {
          const campaign = campaigns?.find((x) => x.id === c.campaignId);
          const alive = c.combatants.filter((x) => !x.defeated).length;
          return (
            <a key={c.id} className={s.card} href={`#/combate/${c.id}`}>
              <span className={s.name}>{c.name}</span>
              <span className={s.meta}>
                {resolveSystem(c.system).name}
                {campaign ? ` · ${campaign.name}` : ''}
              </span>
              <span className={s.actions}>
                <Badge tone={TONE[c.status]}>{COMBAT_STATUS_LABEL[c.status]}</Badge>
                {c.round > 0 && <Badge>Rodada {c.round}</Badge>}
                <span className={s.muted}>
                  {c.combatants.length} combatente(s){c.combatants.length ? `, ${alive} ativo(s)` : ''}
                </span>
              </span>
            </a>
          );
        })}
      </div>
      <NewCombatDialog open={creating} onClose={() => setCreating(false)} campaignId={scope || params.get('campanha') || ''} />
    </>
  );
}

function NewCombatDialog({ open, onClose, campaignId }: { open: boolean; onClose: () => void; campaignId: string }) {
  const navigate = useNavigate();
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const systems = listSystems().filter((x) => x.status === 'ativo');
  const [name, setName] = useState('');
  const [campaign, setCampaign] = useState(campaignId);
  const camp = campaigns?.find((c) => c.id === campaign);
  const [system, setSystem] = useState(systems[0]?.id ?? '');
  const effSystem = camp?.system ?? system;
  const [mode, setMode] = useState<InitiativeMode | ''>('');
  const create = async () => {
    try {
      const c = newCombat(effSystem, { name: name.trim() || 'Combate', campaignId: camp?.id });
      if (mode) c.initiativeMode = mode;
      const saved = await saveCombat(c, `Combate "${c.name}" criado`, 'criar');
      onClose();
      navigate(`/combate/${saved.id}`);
    } catch (e) {
      notify.error((e as Error).message);
    }
  };
  return (
    <Dialog
      title="Novo combate"
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="swords" onClick={create}>
            Criar
          </Button>
        </>
      }
    >
      <Field label="Nome" htmlFor="nc-name">
        <TextInput id="nc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Emboscada na estrada" maxLength={200} />
      </Field>
      <Field label="Campanha" htmlFor="nc-camp" help="Opcional. O sistema passa a ser o da campanha.">
        <Select id="nc-camp" value={campaign} onChange={(e) => setCampaign(e.target.value)}>
          <option value="">Nenhuma (avulso)</option>
          {(campaigns ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      {!camp && (
        <Field label="Sistema" htmlFor="nc-sys">
          <Select id="nc-sys" value={system} onChange={(e) => setSystem(e.target.value)}>
            {systems.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Ordem dos turnos" htmlFor="nc-mode" help={resolveSystem(effSystem).combat?.initiative ? `Padrão do sistema: rolar ${resolveSystem(effSystem).combat!.initiative!.roll} + bônus.` : 'O sistema não define rolagem de iniciativa: padrão é ordem livre.'}>
        <Select id="nc-mode" value={mode} onChange={(e) => setMode(e.target.value as InitiativeMode | '')}>
          <option value="">Padrão do sistema</option>
          {(Object.keys(INITIATIVE_MODE_LABEL) as InitiativeMode[]).map((m) => (
            <option key={m} value={m}>
              {INITIATIVE_MODE_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
    </Dialog>
  );
}
