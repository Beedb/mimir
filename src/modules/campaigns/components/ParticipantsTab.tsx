import { useState } from 'react';
import type { Participant, ParticipantRole } from '@/core/campaigns/types';
import { Badge, Button, Checkbox, Field, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { CommitInput } from '@/modules/characters/components/Commit';
import { createId } from '@/shared/utilities/ids';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export const ROLE_LABEL: Record<ParticipantRole, string> = { mestre: 'Mestre', jogador: 'Jogador(a)', convidado: 'Convidado(a)' };

export function ParticipantsTab({ campaign: c, update, sessions }: CampaignCtx) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<ParticipantRole>('jogador');

  const patch = (id: string, p: Partial<Participant>, summary: string) => update({ participants: c.participants.map((x) => (x.id === id ? { ...x, ...p } : x)) }, summary);
  const attendance = (id: string) => sessions.filter((x) => x.status === 'realizada' && x.participantIds.includes(id)).length;
  const played = sessions.filter((x) => x.status === 'realizada').length;

  return (
    <div className={uiStyles.stack}>
      <form
        className={s.inlineForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void update({ participants: [...c.participants, { id: createId(), name: name.trim(), role, active: true }] }, `Participante "${name.trim()}" adicionado`);
          setName('');
        }}
      >
        <Field label="Nome do participante" htmlFor="pt-name">
          <TextInput id="pt-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Papel" htmlFor="pt-role">
          <Select id="pt-role" value={role} onChange={(e) => setRole(e.target.value as ParticipantRole)}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="primary" icon="plus" disabled={!name.trim()}>
          Adicionar
        </Button>
      </form>

      {!c.participants.length && <p className={uiStyles.muted}>Nenhum participante. Adicione o mestre e os jogadores para registrar presença nas sessões.</p>}
      <ul className={s.list}>
        {c.participants.map((p) => (
          <li key={p.id} className={`${s.item} ${p.active ? '' : s.dim}`}>
            <div className={s.itemHead}>
              <span className={s.badges}>
                <span className={s.itemTitle}>{p.name}</span>
                <Badge tone={p.role === 'mestre' ? 'accent' : 'default'}>{ROLE_LABEL[p.role]}</Badge>
                {played > 0 && (
                  <Badge>
                    Presença {attendance(p.id)}/{played}
                  </Badge>
                )}
              </span>
              <span className={s.actions}>
                <Checkbox label="Ativo" checked={p.active} onChange={(e) => patch(p.id, { active: e.target.checked }, `${p.name}: ${e.target.checked ? 'ativo' : 'inativo'}`)} />
                <Button
                  size="sm"
                  variant="danger"
                  icon="trash"
                  iconOnly
                  onClick={() => update({ participants: c.participants.filter((x) => x.id !== p.id), trajectories: c.trajectories.map((t) => (t.participantId === p.id ? { ...t, participantId: undefined } : t)) }, `Participante "${p.name}" removido`)}
                >
                  Remover {p.name}
                </Button>
              </span>
            </div>
            <div className={s.formGrid}>
              <Field label="Nome" htmlFor={`pn-${p.id}`}>
                <CommitInput id={`pn-${p.id}`} value={p.name} onCommit={(v) => v.trim() && patch(p.id, { name: v.trim() }, 'Participante renomeado')} />
              </Field>
              <Field label="Papel" htmlFor={`pr-${p.id}`}>
                <Select id={`pr-${p.id}`} value={p.role} onChange={(e) => patch(p.id, { role: e.target.value as ParticipantRole }, `${p.name}: papel alterado`)}>
                  {Object.entries(ROLE_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Contato" htmlFor={`pc-${p.id}`}>
                <CommitInput id={`pc-${p.id}`} value={p.contact ?? ''} onCommit={(v) => patch(p.id, { contact: v.trim() || undefined }, `${p.name}: contato alterado`)} />
              </Field>
              <Field label="Notas" htmlFor={`pno-${p.id}`}>
                <CommitInput id={`pno-${p.id}`} value={p.notes ?? ''} onCommit={(v) => patch(p.id, { notes: v.trim() || undefined }, `${p.name}: notas alteradas`)} />
              </Field>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
