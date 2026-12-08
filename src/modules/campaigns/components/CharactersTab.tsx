import { PortraitImg } from '@/modules/images/Portrait';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getCampaign, linkCharacter, listCampaigns, transferCharacter, TRANSFER_PARTS, unlinkCharacter, type TransferPart } from '@/core/campaigns/repository';
import { TRAJECTORY_STATUS_LABEL, type CampaignRecord, type Trajectory, type TrajectoryStatus } from '@/core/campaigns/types';
import type { CharacterRecord } from '@/core/characters/types';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, ButtonLink, Checkbox, Dialog, Field, MarkdownField, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export function CharactersTab(ctx: CampaignCtx) {
  const { campaign: c, allCharacters, sessions, update } = ctx;
  const [linkOpen, setLinkOpen] = useState(false);
  const [transfer, setTransfer] = useState<{ source: CharacterRecord; targetId?: string } | null>(null);
  const [bringOpen, setBringOpen] = useState(false);
  const byId = new Map(allCharacters.map((x) => [x.id, x]));
  const patch = (id: string, p: Partial<Trajectory>, summary: string) => update({ trajectories: c.trajectories.map((t) => (t.characterId === id ? { ...t, ...p } : t)) }, summary);
  const sessionsOf = (id: string) => sessions.filter((x) => x.status === 'realizada' && x.characterIds.includes(id));

  return (
    <div className={uiStyles.stack}>
      <p className={uiStyles.muted}>
        A ficha é a fonte dos dados do personagem; aqui fica a trajetória dele nesta campanha. Transferir para outra campanha cria uma cópia (total ou seletiva) — a ficha de origem não muda.
      </p>
      <div className={s.actions}>
        <Button variant="primary" icon="link" onClick={() => setLinkOpen(true)}>
          Vincular ficha existente
        </Button>
        <Button icon="copy" onClick={() => setBringOpen(true)}>
          Trazer cópia de outra ficha
        </Button>
        <ButtonLink to="/personagens/novo" icon="plus" variant="ghost">
          Criar personagem
        </ButtonLink>
      </div>

      {!c.trajectories.length && <p className={uiStyles.muted}>Nenhum personagem na campanha.</p>}
      <ul className={s.list}>
        {c.trajectories.map((t) => {
          const ch = byId.get(t.characterId);
          const linked = ch?.campaignId === c.id;
          const attended = sessionsOf(t.characterId);
          return (
            <li key={t.characterId} className={`${s.item} ${t.status === 'ativo' ? '' : s.dim}`}>
              <div className={s.itemHead}>
                {ch ? (
                  <Link to={`/personagens/${ch.id}`} className={s.rowLink}>
                    <PortraitImg record={ch} className={s.portrait} fallback={<span className={s.portrait}>{(ch.name || '?').slice(0, 1)}</span>} />
                    <span>
                      <span className={s.itemTitle}>{ch.name || 'Sem nome'}</span>
                      <span className={uiStyles.muted}> — {[ch.race?.name, ch.classes.map((x) => `${x.name} ${x.levels}`).join(' / ')].filter(Boolean).join(' • ') || 'construção incompleta'} · nível {ch.level}</span>
                    </span>
                  </Link>
                ) : (
                  <span className={s.itemTitle}>
                    {t.name} <Badge tone="warning">ficha excluída</Badge>
                  </span>
                )}
                <span className={s.badges}>
                  <Badge tone={t.status === 'ativo' ? 'valid' : 'default'}>{TRAJECTORY_STATUS_LABEL[t.status]}</Badge>
                  <Badge>{attended.length} sessão(ões)</Badge>
                  {t.copiedFrom && <Badge title="Transferido por cópia">cópia</Badge>}
                  {ch && !linked && <Badge tone="warning" title="A ficha não está mais vinculada a esta campanha">desvinculada</Badge>}
                </span>
              </div>
              <div className={s.formGrid}>
                <Field label="Situação" htmlFor={`ts-${t.characterId}`}>
                  <Select id={`ts-${t.characterId}`} value={t.status} onChange={(e) => patch(t.characterId, { status: e.target.value as TrajectoryStatus }, `${t.name}: ${TRAJECTORY_STATUS_LABEL[e.target.value as TrajectoryStatus]}`)}>
                    {Object.entries(TRAJECTORY_STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Jogador(a)" htmlFor={`tp-${t.characterId}`}>
                  <Select id={`tp-${t.characterId}`} value={t.participantId ?? ''} onChange={(e) => patch(t.characterId, { participantId: e.target.value || undefined }, `${t.name}: jogador alterado`)}>
                    <option value="">—</option>
                    {c.participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Entrou em" htmlFor={`tj-${t.characterId}`}>
                  <TextInput id={`tj-${t.characterId}`} type="date" value={t.joinedAt} onChange={(e) => patch(t.characterId, { joinedAt: e.target.value }, `${t.name}: data de entrada alterada`)} />
                </Field>
              </div>
              <MarkdownField label="Trajetória na campanha" rows={5} value={t.notes} onCommit={(v) => patch(t.characterId, { notes: v }, `${t.name}: trajetória editada`)} startInPreview />
              {attended.length > 0 && (
                <p className={uiStyles.muted}>
                  Presente em:{' '}
                  {attended.map((x, i) => (
                    <span key={x.id}>
                      {i > 0 && ', '}
                      <Link to={`/campanhas/${c.id}/sessoes/${x.id}`}>#{x.number}</Link>
                    </span>
                  ))}
                </p>
              )}
              <div className={s.actions}>
                {ch && (
                  <Button size="sm" icon="copy" onClick={() => setTransfer({ source: ch })}>
                    Copiar para outra campanha
                  </Button>
                )}
                {ch && linked && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await unlinkCharacter(c, ch.id);
                      notify.success(`${ch.name || 'Personagem'} saiu da campanha.`, 'A ficha continua em Personagens; a trajetória fica registrada.');
                    }}
                  >
                    Desvincular ficha
                  </Button>
                )}
                {(!ch || !linked) && (
                  <Button size="sm" variant="danger" icon="trash" onClick={() => update({ trajectories: c.trajectories.filter((x) => x.characterId !== t.characterId) }, `Trajetória de "${t.name}" removida`)}>
                    Remover registro
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <LinkDialog open={linkOpen} onClose={() => setLinkOpen(false)} campaign={c} characters={allCharacters.filter((x) => x.kind === 'character' && x.system === c.system && x.campaignId !== c.id)} />
      <BringCopyDialog open={bringOpen} onClose={() => setBringOpen(false)} characters={allCharacters.filter((x) => x.kind === 'character' && x.system === c.system)} onPick={(source) => setTransfer({ source, targetId: c.id })} />
      {transfer && <TransferDialog source={transfer.source} defaultTarget={transfer.targetId} onClose={() => setTransfer(null)} />}
    </div>
  );
}

function LinkDialog({ open, onClose, campaign, characters }: { open: boolean; onClose: () => void; campaign: CampaignRecord; characters: CharacterRecord[] }) {
  const [id, setId] = useState('');
  const [participant, setParticipant] = useState('');
  const free = characters.filter((x) => !x.campaignId);
  const busy = characters.filter((x) => x.campaignId);
  return (
    <Dialog
      title="Vincular ficha existente"
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            icon="link"
            disabled={!id}
            onClick={async () => {
              try {
                await linkCharacter(campaign, id, participant || undefined);
                notify.success('Personagem vinculado.');
                setId('');
                onClose();
              } catch (e) {
                notify.warning((e as Error).message);
              }
            }}
          >
            Vincular
          </Button>
        </>
      }
    >
      {!characters.length ? (
        <p className={uiStyles.muted}>Nenhuma ficha deste sistema disponível. Crie um personagem primeiro.</p>
      ) : (
        <div className={uiStyles.stack}>
          <Field label="Ficha" htmlFor="lk-char" help="Fichas já em outra campanha só podem entrar por cópia (Trazer cópia de outra ficha).">
            <Select id="lk-char" value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">Escolha…</option>
              {free.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name || 'Sem nome'} (nível {x.level})
                </option>
              ))}
              {busy.length > 0 && (
                <optgroup label="Em outra campanha">
                  {busy.map((x) => (
                    <option key={x.id} value={x.id} disabled>
                      {x.name || 'Sem nome'}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Field>
          <Field label="Jogador(a)" htmlFor="lk-part">
            <Select id="lk-part" value={participant} onChange={(e) => setParticipant(e.target.value)}>
              <option value="">—</option>
              {campaign.participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
    </Dialog>
  );
}

function BringCopyDialog({ open, onClose, characters, onPick }: { open: boolean; onClose: () => void; characters: CharacterRecord[]; onPick: (c: CharacterRecord) => void }) {
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const name = (id?: string) => (id ? (campaigns?.find((x) => x.id === id)?.name ?? 'outra campanha') : 'sem campanha');
  return (
    <Dialog title="Trazer cópia de outra ficha" open={open} onClose={onClose}>
      <p className={uiStyles.muted}>Escolha a ficha de origem. Na próxima etapa você decide o que copiar; a ficha original não é alterada.</p>
      {!characters.length && <p className={uiStyles.muted}>Nenhuma ficha deste sistema.</p>}
      <ul className={s.list}>
        {characters.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              className={s.item}
              style={{ width: '100%', textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }}
              onClick={() => {
                onClose();
                onPick(x);
              }}
            >
              <span className={s.itemTitle}>{x.name || 'Sem nome'}</span>
              <span className={uiStyles.muted}>
                Nível {x.level} · {name(x.campaignId)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function TransferDialog({ source, defaultTarget, onClose }: { source: CharacterRecord; defaultTarget?: string; onClose: () => void }) {
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const targets = (campaigns ?? []).filter((x) => x.system === source.system && x.id !== source.campaignId);
  const [target, setTarget] = useState(defaultTarget ?? '');
  const [mode, setMode] = useState<'total' | 'seletiva'>('total');
  const [parts, setParts] = useState<TransferPart[]>(['construcao', 'habilidades', 'historia']);
  const [name, setName] = useState(source.name);
  const [busy, setBusy] = useState(false);
  const chosen = target || targets[0]?.id || '';

  return (
    <Dialog
      title={`Copiar "${source.name || 'Sem nome'}" para outra campanha`}
      open
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            icon="copy"
            disabled={!chosen || busy || (mode === 'seletiva' && !parts.length)}
            onClick={async () => {
              setBusy(true);
              try {
                const t = await getCampaign(chosen);
                if (!t) throw new Error('Campanha de destino não encontrada.');
                await transferCharacter(source, t, mode === 'total' ? 'total' : parts, { name: name.trim() || source.name });
                notify.success('Cópia criada na campanha de destino.', 'A ficha de origem não foi alterada.');
                onClose();
              } catch (e) {
                notify.error('Não foi possível transferir.', (e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Criar cópia
          </Button>
        </>
      }
    >
      {!targets.length ? (
        <p className={uiStyles.muted}>Não há outra campanha do mesmo sistema. Crie a campanha de destino primeiro.</p>
      ) : (
        <div className={uiStyles.stack}>
          <Field label="Campanha de destino" htmlFor="tr-target">
            <Select id="tr-target" value={chosen} onChange={(e) => setTarget(e.target.value)}>
              {targets.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nome da cópia" htmlFor="tr-name">
            <TextInput id="tr-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </Field>
          <Field label="O que copiar" htmlFor="tr-mode">
            <Select id="tr-mode" value={mode} onChange={(e) => setMode(e.target.value as 'total' | 'seletiva')}>
              <option value="total">Cópia total</option>
              <option value="seletiva">Cópia seletiva</option>
            </Select>
          </Field>
          {mode === 'seletiva' && (
            <div className={uiStyles.stack}>
              {TRANSFER_PARTS.map((p) => (
                <Checkbox
                  key={p.id}
                  label={p.label}
                  checked={parts.includes(p.id)}
                  onChange={(e) => setParts(e.target.checked ? [...parts, p.id] : parts.filter((x) => x !== p.id))}
                />
              ))}
              <p className={uiStyles.muted}>Nome, sistema, jogador e conceito são sempre copiados.</p>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
