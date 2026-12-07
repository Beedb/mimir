/**
 * Lista de NPCs/inimigos (biblioteca pessoal ou de uma campanha) com cartões
 * compactos ou detalhados, criação, cópia/vínculo da biblioteca e dos pacotes.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { listCampaigns } from '@/core/campaigns/repository';
import { notify } from '@/core/notifications/notify';
import { copyNpc, deleteNpc, exportNpcs, importNpcs, listNpcs, newNpc, npcFromContent, saveNpc } from '@/core/npcs/repository';
import { NPC_KIND_LABEL, type NpcKind, type NpcRecord } from '@/core/npcs/types';
import { systemContents } from '@/core/packages/repository';
import { listSystems, resolveSystem } from '@/systems/registry';
import { Badge, Button, Dialog, Field, FileDrop, SearchInput, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { downloadJson } from '@/shared/utilities/download';
import { normalizeSearch } from '@/shared/utilities/ids';
import { creatureType, statFields, useResolvedNpcs } from '../helpers';
import { creatureOf } from '@/systems/registry';
import { NpcCard } from './NpcCard';
import s from '../npcs.module.css';

const DETAIL_KEY = 'mimir.npcs.detailed';

export function NpcList({ system, campaignId, kind, showScope }: { system?: string; campaignId?: string | null; kind?: NpcKind; showScope?: boolean }) {
  const npcs = useLiveQuery(() => listNpcs({ campaignId: campaignId === undefined ? undefined : campaignId, kind }), [campaignId, kind]);
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const resolved = useResolvedNpcs(npcs);
  const [query, setQuery] = useState('');
  const [detailed, setDetailed] = useState(() => localStorage.getItem(DETAIL_KEY) === '1');
  const [createOpen, setCreateOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [packageOpen, setPackageOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const kindLabel = kind ? NPC_KIND_LABEL[kind] : 'NPC';
  const campaignName = (id?: string) => (id ? (campaigns?.find((c) => c.id === id)?.name ?? 'campanha') : '');

  const q = normalizeSearch(query);
  const list = (npcs ?? []).filter((n) => {
    if (system && n.system !== system) return false;
    if (!q) return true;
    const r = resolved?.get(n.id)?.npc ?? n;
    return normalizeSearch(`${r.name} ${r.concept} ${r.role} ${r.location} ${r.tags.join(' ')} ${r.attitude}`).includes(q);
  });

  const remove = async (n: NpcRecord) => {
    if (!(await confirm({ title: `Excluir ${NPC_KIND_LABEL[n.kind]}`, message: <p>“{n.name}” será removido (pode ser desfeito pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
    try {
      await deleteNpc(n);
      notify.success('Excluído.');
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };

  return (
    <div className={uiStyles.stack}>
      <div className={s.toolbar}>
        <div className={s.actions}>
          <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
            Novo {kindLabel}
          </Button>
          {campaignId && (
            <Button icon="users" onClick={() => setLibraryOpen(true)}>
              Da biblioteca
            </Button>
          )}
          <Button icon="grimoire" onClick={() => setPackageOpen(true)}>
            Dos pacotes
          </Button>
          <Button icon="upload" variant="ghost" onClick={() => setImportOpen(true)}>
            Importar
          </Button>
          {list.length > 0 && (
            <Button icon="download" variant="ghost" onClick={() => downloadJson(exportNpcs(list), `${kind ?? 'npcs'}.mimir-npcs.json`, settings.files.exportPretty)}>
              Exportar lista
            </Button>
          )}
        </div>
        <div className={s.actions}>
          <Button
            size="sm"
            variant={detailed ? 'primary' : 'default'}
            icon="list"
            aria-pressed={detailed}
            onClick={() => {
              localStorage.setItem(DETAIL_KEY, detailed ? '0' : '1');
              setDetailed(!detailed);
            }}
          >
            Cartões detalhados
          </Button>
          <SearchInput label={`Buscar ${kind === 'inimigo' ? 'inimigos' : 'NPCs'}`} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {npcs && !list.length && (
        <p className={uiStyles.muted}>
          {query ? 'Nada encontrado.' : `Nenhum ${kind === "inimigo" ? "inimigo" : "NPC"} ${campaignId ? 'nesta campanha' : campaignId === null ? 'na biblioteca pessoal' : 'ainda'}. Crie um, traga da biblioteca ou dos pacotes instalados.`}
        </p>
      )}

      <div className={cx(s.grid, detailed && s.gridDetailed)}>
        {list.map((n) => {
          const r = resolved?.get(n.id);
          return (
            <NpcCard
              key={n.id}
              npc={r?.npc ?? n}
              broken={r?.broken}
              detailed={detailed}
              campaignName={showScope ? campaignName(n.campaignId) : undefined}
              actions={
                <>
                  <Button size="sm" icon="copy" iconOnly onClick={() => copyNpc(n, { mode: 'copia', campaignId: n.campaignId }).then(() => notify.success('Cópia criada.'))}>
                    Duplicar {n.name}
                  </Button>
                  <Button size="sm" variant="danger" icon="trash" iconOnly onClick={() => remove(n)}>
                    Excluir {n.name}
                  </Button>
                </>
              }
            />
          );
        })}
      </div>

      <CreateNpcDialog open={createOpen} onClose={() => setCreateOpen(false)} system={system} campaignId={campaignId ?? undefined} kind={kind} onCreated={(id) => navigate(`/npcs/${id}`)} />
      {campaignId && system && <FromLibraryDialog open={libraryOpen} onClose={() => setLibraryOpen(false)} system={system} campaignId={campaignId} kind={kind} />}
      <FromPackageDialog open={packageOpen} onClose={() => setPackageOpen(false)} system={system} campaignId={campaignId ?? undefined} kind={kind ?? 'inimigo'} />
      <Dialog title="Importar NPCs" open={importOpen} onClose={() => setImportOpen(false)}>
        <p className={uiStyles.muted}>Arquivos .mimir-npcs.json exportados pelo Mímir (biblioteca compartilhada). Entram como cópias independentes{campaignId ? ' nesta campanha' : ' na biblioteca pessoal'}.</p>
        <FileDrop
          accept=".json,application/json"
          onFiles={async (files) => {
            for (const f of files) {
              try {
                const out = await importNpcs(JSON.parse(await f.text()), campaignId ?? undefined);
                notify.success(`${out.length} registro(s) importado(s).`);
                setImportOpen(false);
              } catch (e) {
                notify.error(`Não foi possível importar ${f.name}`, (e as Error).message);
              }
            }
          }}
        >
          Solte aqui ou clique para escolher
        </FileDrop>
      </Dialog>
    </div>
  );
}

function CreateNpcDialog({ open, onClose, system, campaignId, kind, onCreated }: { open: boolean; onClose: () => void; system?: string; campaignId?: string; kind?: NpcKind; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [k, setK] = useState<NpcKind>(kind ?? 'npc');
  const [sys, setSys] = useState(system ?? 'tormenta20');
  const create = async () => {
    if (!name.trim()) return;
    const rec = await saveNpc(newNpc(system ?? sys, kind ?? k, { name: name.trim(), campaignId }), `${NPC_KIND_LABEL[kind ?? k]} "${name.trim()}" criado`, 'criar');
    setName('');
    onClose();
    onCreated(rec.id);
  };
  return (
    <Dialog
      title={`Novo ${NPC_KIND_LABEL[kind ?? k]}`}
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="check" disabled={!name.trim()} onClick={create}>
            Criar
          </Button>
        </>
      }
    >
      <form
        className={uiStyles.stack}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <Field label="Nome" htmlFor="npc-new-name">
          <TextInput id="npc-new-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        {!kind && (
          <Field label="Tipo" htmlFor="npc-new-kind">
            <Select id="npc-new-kind" value={k} onChange={(e) => setK(e.target.value as NpcKind)}>
              <option value="npc">NPC</option>
              <option value="inimigo">Inimigo</option>
            </Select>
          </Field>
        )}
        {!system && (
          <Field label="Sistema" htmlFor="npc-new-sys">
            <Select id="npc-new-sys" value={sys} onChange={(e) => setSys(e.target.value)}>
              {listSystems().map((sy) => (
                <option key={sy.id} value={sy.id}>
                  {sy.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <p className={uiStyles.muted}>Começa como ficha simples; a ficha avançada (estatísticas do sistema) pode ser ativada depois.</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

function FromLibraryDialog({ open, onClose, system, campaignId, kind }: { open: boolean; onClose: () => void; system: string; campaignId: string; kind?: NpcKind }) {
  const library = useLiveQuery(() => (open ? listNpcs({ campaignId: null, kind }) : Promise.resolve([])), [open, kind]);
  const [mode, setMode] = useState<'copia' | 'vinculo'>('copia');
  const [query, setQuery] = useState('');
  const q = normalizeSearch(query);
  const list = (library ?? []).filter((n) => n.system === system && (!q || normalizeSearch(n.name).includes(q)));
  return (
    <Dialog title="Trazer da biblioteca pessoal" open={open} onClose={onClose} wide>
      <div className={uiStyles.stack}>
        <Field label="Modo" htmlFor="lib-mode" help="Cópia: independente, pode ser alterada à vontade. Vínculo: mostra sempre os dados do original (só as notas são da campanha).">
          <Select id="lib-mode" value={mode} onChange={(e) => setMode(e.target.value as 'copia' | 'vinculo')}>
            <option value="copia">Cópia independente</option>
            <option value="vinculo">Vínculo com o original</option>
          </Select>
        </Field>
        <SearchInput label="Buscar na biblioteca" value={query} onChange={(e) => setQuery(e.target.value)} />
        {!list.length && <p className={uiStyles.muted}>Nada na biblioteca pessoal deste sistema.</p>}
        <ul className={s.pickList}>
          {list.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className={s.pickItem}
                onClick={async () => {
                  await copyNpc(n, { mode, campaignId });
                  notify.success(`${n.name} adicionado (${mode === 'copia' ? 'cópia' : 'vínculo'}).`);
                }}
              >
                <strong>{n.name}</strong>
                <span className={uiStyles.muted}>{[NPC_KIND_LABEL[n.kind], n.concept, n.role].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

function FromPackageDialog({ open, onClose, system, campaignId, kind }: { open: boolean; onClose: () => void; system?: string; campaignId?: string; kind: NpcKind }) {
  const [sys, setSys] = useState(system ?? 'tormenta20');
  const effective = system ?? sys;
  const contents = useLiveQuery(() => (open ? systemContents(effective) : Promise.resolve([])), [open, effective]);
  const [mode, setMode] = useState<'copia' | 'vinculo'>('copia');
  const [k, setK] = useState<NpcKind>(kind);
  const [query, setQuery] = useState('');
  const [onlyCreatures, setOnlyCreatures] = useState(true);
  const q = normalizeSearch(query);
  const list = (contents ?? [])
    .filter((c) => (onlyCreatures ? c.type === creatureType(effective) : true) && (!q || normalizeSearch(`${c.title} ${c.data.tags?.join(' ') ?? ''}`).includes(q)))
    .slice(0, 200);
  const keys = statFields(effective).map((f) => f.key);
  return (
    <Dialog title="Trazer dos pacotes" open={open} onClose={onClose} wide>
      <div className={uiStyles.stack}>
        <div className={s.formGrid}>
          {!system && (
            <Field label="Sistema" htmlFor="pk-sys">
              <Select id="pk-sys" value={sys} onChange={(e) => setSys(e.target.value)}>
                <option value="tormenta20">{resolveSystem('tormenta20').name}</option>
              </Select>
            </Field>
          )}
          <Field label="Entrar como" htmlFor="pk-kind">
            <Select id="pk-kind" value={k} onChange={(e) => setK(e.target.value as NpcKind)}>
              <option value="inimigo">Inimigo</option>
              <option value="npc">NPC</option>
            </Select>
          </Field>
          <Field label="Modo" htmlFor="pk-mode">
            <Select id="pk-mode" value={mode} onChange={(e) => setMode(e.target.value as 'copia' | 'vinculo')}>
              <option value="copia">Cópia (editável)</option>
              <option value="vinculo">Vínculo (acompanha o pacote)</option>
            </Select>
          </Field>
          <Field label="Mostrar" htmlFor="pk-only">
            <Select id="pk-only" value={onlyCreatures ? '1' : '0'} onChange={(e) => setOnlyCreatures(e.target.value === '1')}>
              <option value="1">Só ameaças/criaturas</option>
              <option value="0">Todos os assuntos</option>
            </Select>
          </Field>
        </div>
        <SearchInput label="Buscar nos pacotes" value={query} onChange={(e) => setQuery(e.target.value)} />
        {contents && !list.length && <p className={uiStyles.muted}>Nenhum assunto encontrado nos pacotes ativos deste sistema.</p>}
        <ul className={s.pickList}>
          {list.map((c) => {
            const f = c.data.mechanics?.fields ?? {};
            return (
              <li key={c.uid}>
                <button
                  type="button"
                  className={s.pickItem}
                  onClick={async () => {
                    await npcFromContent(c, { mode, kind: k, campaignId, statKeys: keys });
                    notify.success(`${c.title} adicionado (${mode === 'copia' ? 'cópia' : 'vínculo'}).`);
                  }}
                >
                  <span className={s.badges}>
                    <strong>{c.title}</strong>
                    {f[creatureOf(effective).levelField] !== undefined && <Badge>{creatureOf(effective).levelLabel} {String(f[creatureOf(effective).levelField])}</Badge>}
                    {(c.data.tags ?? []).filter((t) => !(f[creatureOf(effective).levelField] !== undefined && t.startsWith(`${creatureOf(effective).levelLabel} `))).slice(0, 2).map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </span>
                  {c.data.summary && <span className={uiStyles.muted}>{c.data.summary.slice(0, 160)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
