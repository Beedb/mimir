/**
 * Ficha de NPC/inimigo: simples (narrativa) e avançada (estatísticas do sistema).
 * Vínculos mostram os dados do original; só as notas locais são editáveis.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { listCampaigns } from '@/core/campaigns/repository';
import { readFileAsDataUrl } from '@/core/files/files';
import { notify } from '@/core/notifications/notify';
import { copyNpc, deleteNpc, exportNpcs, getNpc, resolveNpc, saveNpc, unlinkNpc, type NpcDraft } from '@/core/npcs/repository';
import { NPC_KIND_LABEL, type NpcAbility, type NpcKind, type NpcRecord } from '@/core/npcs/types';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, EmptyState, Field, Markdown, MarkdownField, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { CommitInput, CommitTextArea } from '@/modules/characters/components/Commit';
import { downloadJson } from '@/shared/utilities/download';
import { createId } from '@/shared/utilities/ids';
import { contentResolver, statFields } from './helpers';
import s from './npcs.module.css';

export function NpcPage() {
  const { id } = useParams();
  const record = useLiveQuery(async () => (id ? ((await getNpc(id)) ?? null) : null), [id]);
  const resolved = useLiveQuery(async () => (record ? resolveNpc(record, contentResolver, statFields(record.system).map((f) => f.key)) : undefined), [record]);
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [newStat, setNewStat] = useState('');

  if (record === undefined) return null;
  if (!record)
    return (
      <EmptyState icon="person" title="NPC não encontrado" actions={<Link to="/npcs">Voltar</Link>}>
        <p>Ele pode ter sido excluído.</p>
      </EmptyState>
    );

  const npc: NpcDraft = resolved?.npc ?? record;
  const linked = !!record.linkedTo;
  const fields = statFields(record.system);
  const extraKeys = Object.keys(npc.stats).filter((k) => !fields.some((f) => f.key === k));
  const campaign = campaigns?.find((c) => c.id === record.campaignId);

  const save = async (patch: Partial<NpcRecord>, summary: string) => {
    const cur = await getNpc(record.id);
    if (!cur) return;
    try {
      await saveNpc({ ...cur, ...patch }, `${cur.name}: ${summary}`);
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };
  const setStat = (key: string, value: string) => {
    const stats = { ...record.stats };
    if (value === '') delete stats[key];
    else stats[key] = /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : value;
    void save({ stats }, `estatística ${key}`);
  };
  const setAbilities = (abilities: NpcAbility[], summary: string) => save({ abilities }, summary);

  return (
    <>
      <header className={s.header}>
        <div className={uiStyles.row} style={{ alignItems: 'center', gap: 'var(--space-3)' }}>
          {npc.portrait ? (
            <img src={npc.portrait} alt="" className={`${s.portrait} ${s.portraitLarge}`} />
          ) : (
            <span className={`${s.portrait} ${s.portraitLarge}`} aria-hidden="true" style={{ fontSize: '2.5rem' }}>
              {(npc.name || '?').slice(0, 1).toUpperCase()}
            </span>
          )}
          <div>
            <p className={s.eyebrow}>
              <Link to={`/npcs?tipo=${record.kind}`}>{record.kind === 'inimigo' ? 'Inimigos' : 'NPCs'}</Link>
              {campaign && (
                <>
                  {' · '}
                  <Link to={`/campanhas/${campaign.id}?aba=${record.kind === 'inimigo' ? 'inimigos' : 'npcs'}`}>{campaign.name}</Link>
                </>
              )}
            </p>
            <h1 className={s.title}>{npc.name}</h1>
            <div className={s.badges} style={{ marginTop: 'var(--space-2)' }}>
              <Badge tone={record.kind === 'inimigo' ? 'warning' : 'default'}>{NPC_KIND_LABEL[record.kind]}</Badge>
              <Badge>{resolveSystem(record.system).name}</Badge>
              <Badge tone={npc.mode === 'avancada' ? 'accent' : 'default'}>{npc.mode === 'avancada' ? 'Ficha avançada' : 'Ficha simples'}</Badge>
              {record.copiedFrom && <Badge title="Origem da cópia">copiado de {record.copiedFrom.title}</Badge>}
            </div>
          </div>
        </div>
        <div className={s.actions}>
          <Button
            icon="copy"
            onClick={async () => {
              const c = await copyNpc(record, { mode: 'copia', campaignId: record.campaignId, name: `${npc.name} (cópia)` });
              notify.success('Cópia criada.');
              navigate(`/npcs/${c.id}`);
            }}
          >
            Duplicar
          </Button>
          {record.campaignId && !linked && (
            <Button
              icon="users"
              onClick={async () => {
                await copyNpc(record, { mode: 'copia' });
                notify.success('Cópia guardada na biblioteca pessoal.');
              }}
            >
              Copiar para a biblioteca
            </Button>
          )}
          <Button icon="download" onClick={() => downloadJson(exportNpcs([{ ...record, ...(npc as NpcRecord), linkedTo: undefined }]), `${npc.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'npc'}.mimir-npcs.json`, settings.files.exportPretty)}>
            Exportar
          </Button>
          <Button
            variant="danger"
            icon="trash"
            iconOnly
            onClick={async () => {
              if (!(await confirm({ title: 'Excluir', message: <p>“{npc.name}” será removido (pode ser desfeito pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
              try {
                await deleteNpc(record);
                notify.success('Excluído.');
                navigate(campaign ? `/campanhas/${campaign.id}?aba=${record.kind === 'inimigo' ? 'inimigos' : 'npcs'}` : '/npcs');
              } catch (e) {
                notify.warning((e as Error).message);
              }
            }}
          >
            Excluir
          </Button>
        </div>
      </header>

      {linked && (
        <div className={s.notice} style={{ marginBottom: 'var(--space-4)' }}>
          <p style={{ margin: 0 }}>
            {resolved?.broken ? (
              <>O original deste vínculo não existe mais (pacote removido ou NPC excluído). Os dados exibidos são os últimos guardados aqui.</>
            ) : (
              <>
                Este registro é um <strong>vínculo</strong>: exibe os dados de{' '}
                {record.linkedTo!.type === 'npc' ? <Link to={`/npcs/${record.linkedTo!.id}`}>{npc.name}</Link> : 'um assunto de pacote'} e acompanha as alterações do original. Só as notas são deste
                registro.
              </>
            )}
          </p>
          <div className={s.actions} style={{ marginTop: 'var(--space-2)' }}>
            <Button
              size="sm"
              icon="link"
              onClick={async () => {
                await unlinkNpc(record, npc);
                notify.success('Agora é uma cópia independente.');
              }}
            >
              Desvincular (tornar cópia editável)
            </Button>
          </div>
        </div>
      )}

      <div className={s.twoCol}>
        <div className={uiStyles.stack}>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Ficha {npc.mode === 'avancada' ? 'avançada' : 'simples'}</h2>
            <div className={s.formGrid}>
              <Field label="Nome" htmlFor="np-name">
                <CommitInput id="np-name" value={npc.name} disabled={linked} maxLength={200} onCommit={(v) => v.trim() && save({ name: v.trim() }, 'nome alterado')} />
              </Field>
              <Field label="Conceito" htmlFor="np-concept">
                <CommitInput id="np-concept" value={npc.concept} disabled={linked} maxLength={2000} onCommit={(v) => save({ concept: v }, 'conceito')} placeholder="Ex.: taverneira desconfiada" />
              </Field>
              <Field label="Função na história" htmlFor="np-role">
                <CommitInput id="np-role" value={npc.role} disabled={linked} maxLength={300} onCommit={(v) => save({ role: v }, 'função')} placeholder="Aliado, informante, vilão…" />
              </Field>
              <Field label="Atitude" htmlFor="np-att">
                <CommitInput id="np-att" value={npc.attitude} disabled={linked} maxLength={300} onCommit={(v) => save({ attitude: v }, 'atitude')} placeholder="Amistoso, indiferente, hostil…" />
              </Field>
              <Field label="Local" htmlFor="np-loc">
                <CommitInput id="np-loc" value={npc.location} disabled={linked} maxLength={300} onCommit={(v) => save({ location: v }, 'local')} />
              </Field>
              <Field label="Etiquetas (separadas por vírgula)" htmlFor="np-tags">
                <CommitInput
                  id="np-tags"
                  value={npc.tags.join(', ')}
                  disabled={linked}
                  onCommit={(v) =>
                    save(
                      {
                        tags: v
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .slice(0, 50),
                      },
                      'etiquetas',
                    )
                  }
                />
              </Field>
            </div>
            {linked ? (
              npc.description && <Markdown source={npc.description} />
            ) : (
              <MarkdownField label="Descrição" rows={8} value={npc.description} onCommit={(v) => save({ description: v }, 'descrição')} startInPreview />
            )}
          </section>

          {npc.mode === 'avancada' ? (
            <section className={s.panel}>
              <h2 className={s.panelTitle}>
                Estatísticas ({resolveSystem(record.system).name})
                {!linked && (
                  <Button size="sm" variant="ghost" onClick={() => save({ mode: 'simples' }, 'ficha simples')}>
                    Voltar à ficha simples
                  </Button>
                )}
              </h2>
              {!fields.length && <p className={uiStyles.muted}>O adaptador deste sistema não define campos de estatísticas; use os campos livres abaixo.</p>}
              <div className={s.formGrid}>
                {fields
                  .filter((f) => f.kind !== 'longtext')
                  .map((f) => (
                    <Field key={f.key} label={f.label} htmlFor={`np-st-${f.key}`} help={f.help}>
                      <CommitInput id={`np-st-${f.key}`} value={npc.stats[f.key] ?? ''} disabled={linked} placeholder={f.placeholder} onCommit={(v) => setStat(f.key, v)} />
                    </Field>
                  ))}
              </div>
              {fields
                .filter((f) => f.kind === 'longtext')
                .map((f) => (
                  <Field key={f.key} label={f.label} htmlFor={`np-st-${f.key}`} help={f.help}>
                    <CommitTextArea id={`np-st-${f.key}`} rows={3} value={String(npc.stats[f.key] ?? '')} disabled={linked} onCommit={(v) => setStat(f.key, v)} />
                  </Field>
                ))}
              {extraKeys.length > 0 && (
                <div className={s.formGrid}>
                  {extraKeys.map((k) => (
                    <Field key={k} label={k} htmlFor={`np-x-${k}`} help={linked ? undefined : 'Esvazie para remover.'}>
                      <CommitInput id={`np-x-${k}`} value={npc.stats[k] ?? ''} disabled={linked} onCommit={(v) => setStat(k, v)} />
                    </Field>
                  ))}
                </div>
              )}
              {!linked && (
                <form
                  className={s.actions}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const k = newStat.trim();
                    if (!k || k in record.stats || fields.some((f) => f.key === k)) return;
                    setStat(k, '—');
                    setNewStat('');
                  }}
                >
                  <TextInput aria-label="Nome do campo livre" placeholder="Campo livre (ex.: Resistências)" value={newStat} maxLength={80} onChange={(e) => setNewStat(e.target.value)} />
                  <Button size="sm" icon="plus" type="submit" disabled={!newStat.trim()}>
                    Adicionar campo
                  </Button>
                </form>
              )}
            </section>
          ) : (
            !linked && (
              <section className={s.panel}>
                <h2 className={s.panelTitle}>Ficha avançada</h2>
                <p className={uiStyles.muted}>Acrescenta o bloco de estatísticas do sistema (os mesmos campos das ameaças dos pacotes) e campos livres. Os dados da ficha simples são mantidos.</p>
                <div>
                  <Button icon="layers" onClick={() => save({ mode: 'avancada' }, 'ficha avançada ativada')}>
                    Tornar ficha avançada
                  </Button>
                </div>
              </section>
            )
          )}

          <section className={s.panel}>
            <h2 className={s.panelTitle}>
              Habilidades
              {!linked && (
                <Button size="sm" icon="plus" onClick={() => setAbilities([...record.abilities, { id: createId(), name: 'Nova habilidade', text: '' }], 'habilidade adicionada')}>
                  Adicionar
                </Button>
              )}
            </h2>
            {!npc.abilities.length && <p className={uiStyles.muted}>Nenhuma habilidade registrada.</p>}
            {npc.abilities.map((a, i) =>
              linked ? (
                <div key={a.id} className={s.ability}>
                  <strong>{a.name}</strong>
                  {a.text && <Markdown source={a.text} />}
                </div>
              ) : (
                <div key={a.id} className={s.ability}>
                  <div className={s.actions}>
                    <CommitInput aria-label="Nome da habilidade" value={a.name} maxLength={300} onCommit={(v) => setAbilities(record.abilities.map((x) => (x.id === a.id ? { ...x, name: v } : x)), 'habilidade renomeada')} />
                    <Button size="sm" variant="ghost" icon="chevronUp" iconOnly disabled={i === 0} onClick={() => setAbilities(swap(record.abilities, i, i - 1), 'habilidades reordenadas')}>
                      Subir
                    </Button>
                    <Button size="sm" variant="ghost" icon="chevronDown" iconOnly disabled={i === record.abilities.length - 1} onClick={() => setAbilities(swap(record.abilities, i, i + 1), 'habilidades reordenadas')}>
                      Descer
                    </Button>
                    <Button size="sm" variant="danger" icon="trash" iconOnly onClick={() => setAbilities(record.abilities.filter((x) => x.id !== a.id), 'habilidade removida')}>
                      Remover {a.name}
                    </Button>
                  </div>
                  <CommitTextArea aria-label={`Texto de ${a.name}`} rows={3} value={a.text} onCommit={(v) => setAbilities(record.abilities.map((x) => (x.id === a.id ? { ...x, text: v } : x)), 'habilidade editada')} />
                </div>
              ),
            )}
          </section>
        </div>

        <div className={uiStyles.stack}>
          <section className={s.panel}>
            <h2 className={s.panelTitle}>Organização</h2>
            <Field label="Tipo" htmlFor="np-kind">
              <Select id="np-kind" value={record.kind} onChange={(e) => save({ kind: e.target.value as NpcKind }, `agora é ${NPC_KIND_LABEL[e.target.value as NpcKind]}`)}>
                <option value="npc">NPC</option>
                <option value="inimigo">Inimigo</option>
              </Select>
            </Field>
            <Field label="Campanha" htmlFor="np-camp" help="Sem campanha = biblioteca pessoal.">
              <Select id="np-camp" value={record.campaignId ?? ''} onChange={(e) => save({ campaignId: e.target.value || undefined }, e.target.value ? 'movido para campanha' : 'movido para a biblioteca')}>
                <option value="">Biblioteca pessoal</option>
                {(campaigns ?? [])
                  .filter((c) => c.system === record.system)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </Select>
            </Field>
          </section>
          {!linked && (
            <section className={s.panel}>
              <h2 className={s.panelTitle}>Retrato</h2>
              <div className={s.actions}>
                <Button size="sm" icon="image" onClick={() => fileRef.current?.click()}>
                  {record.portrait ? 'Trocar imagem' : 'Escolher imagem'}
                </Button>
                {record.portrait && (
                  <Button size="sm" variant="ghost" icon="x" onClick={() => save({ portrait: undefined }, 'retrato removido')}>
                    Remover
                  </Button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className={s.hiddenInput}
                tabIndex={-1}
                aria-hidden="true"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (f.size > 2_000_000) return notify.warning('Imagem grande demais (máx. 2 MB).');
                  await save({ portrait: await readFileAsDataUrl(f) }, 'retrato alterado');
                }}
              />
            </section>
          )}
          <section className={s.panel}>
            <MarkdownField label={linked ? 'Notas deste vínculo' : 'Notas do mestre'} rows={8} value={record.notes} onCommit={(v) => save({ notes: v }, 'notas')} startInPreview />
          </section>
        </div>
      </div>
    </>
  );
}

function swap<T>(arr: T[], i: number, j: number): T[] {
  const out = [...arr];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
