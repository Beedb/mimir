/**
 * Listas aleatórias pessoais (nomes, eventos, ganchos…): uma linha por item,
 * peso opcional com "texto | peso". Usadas pelos geradores.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { deleteList, exportLists, importLists, listLists, newList, saveList } from '@/core/gm/repository';
import { expandTemplate, listToText, parseListText, weightedPick } from '@/core/gm/random';
import { LIST_KINDS, type ListKind, type RandomListRecord } from '@/core/gm/types';
import { notify } from '@/core/notifications/notify';
import { listSystems } from '@/systems/registry';
import { Badge, Button, Dialog, Field, FileDrop, Select, TextArea, TextInput } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { downloadJson } from '@/shared/utilities/download';
import { createId } from '@/shared/utilities/ids';
import s from '../gm.module.css';

const kindLabel = (k: ListKind) => LIST_KINDS.find((x) => x.id === k)?.label ?? k;

export function ListsPage() {
  const lists = useLiveQuery(() => listLists(), []);
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const confirm = useConfirm();
  const { settings } = useSettings();
  const handled = useRef<string | null>(null);

  // "?novo=<tipo>" vindo dos geradores: cria uma lista desse tipo.
  useEffect(() => {
    const k = params.get('novo') as ListKind | null;
    if (!k || !LIST_KINDS.some((x) => x.id === k) || handled.current === params.toString()) return;
    handled.current = params.toString();
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.delete('novo');
      return n;
    }, { replace: true });
    void saveList(newList(k, { name: `${kindLabel(k)} — nova lista` }), 'Lista criada', 'criar').then((l) => setSelected(l.id));
  }, [params, setParams]);

  if (!lists) return null;
  const cur = lists.find((l) => l.id === selected) ?? lists[0];

  return (
    <div className={s.twoCol} style={{ gridTemplateColumns: 'minmax(240px, 0.8fr) minmax(0, 2fr)' }}>
      <div className={s.panel}>
        <div className={s.actions}>
          <Button
            variant="primary"
            icon="plus"
            size="sm"
            onClick={async () => {
              const l = await saveList(newList('nomes', { name: 'Nova lista' }), 'Lista criada', 'criar');
              setSelected(l.id);
            }}
          >
            Nova lista
          </Button>
          <Button size="sm" variant="ghost" icon="upload" onClick={() => setImportOpen(true)}>
            Importar
          </Button>
          {lists.length > 0 && (
            <Button size="sm" variant="ghost" icon="download" onClick={() => downloadJson(exportLists(lists), 'listas.mimir-lists.json', settings.files.exportPretty)}>
              Exportar todas
            </Button>
          )}
        </div>
        {!lists.length && <p className={s.muted}>Nenhuma lista. Crie listas de nomes, eventos, ganchos… para os geradores.</p>}
        <ul className={s.list}>
          {lists.map((l) => (
            <li key={l.id}>
              <button type="button" className={cx(s.listItem, cur?.id === l.id && s.listItemActive)} onClick={() => setSelected(l.id)}>
                <strong>{l.name}</strong>
                <span className={s.muted}>
                  {kindLabel(l.kind)} · {l.items.length} itens
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {cur && (
        <ListEditor
          key={cur.id}
          list={cur}
          all={lists}
          onDelete={async () => {
            if (!(await confirm({ title: 'Excluir lista', message: <p>“{cur.name}” será removida (pode ser desfeita pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
            await deleteList(cur);
            setSelected(null);
            notify.success('Lista excluída.');
          }}
          onExport={() => downloadJson(exportLists([cur]), `${cur.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'lista'}.mimir-lists.json`, settings.files.exportPretty)}
        />
      )}
      <Dialog title="Importar listas" open={importOpen} onClose={() => setImportOpen(false)}>
        <FileDrop
          accept=".json,application/json"
          onFiles={async (files) => {
            for (const f of files) {
              try {
                const out = await importLists(JSON.parse(await f.text()));
                notify.success(`${out.length} lista(s) importada(s).`);
                setImportOpen(false);
              } catch (e) {
                notify.error(`Não foi possível importar ${f.name}`, (e as Error).message);
              }
            }
          }}
        >
          Solte um arquivo .mimir-lists.json ou clique para escolher
        </FileDrop>
      </Dialog>
    </div>
  );
}

function ListEditor({ list, all, onDelete, onExport }: { list: RandomListRecord; all: RandomListRecord[]; onDelete: () => void; onExport: () => void }) {
  const [text, setText] = useState(() => listToText(list.items));
  const [sample, setSample] = useState<string | null>(null);
  const dirty = text !== listToText(list.items);
  const save = async (patch: Partial<RandomListRecord>, summary: string) => {
    try {
      await saveList({ ...list, ...patch }, `Lista "${patch.name ?? list.name}": ${summary}`);
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };
  const total = list.items.reduce((a, i) => a + i.weight, 0);
  return (
    <div className={s.panel}>
      <div className={s.formGrid}>
        <Field label="Nome" htmlFor="ls-name" help="É o nome usado nos modelos: {nome}.">
          <TextInput id="ls-name" defaultValue={list.name} maxLength={200} onBlur={(e) => e.target.value.trim() && e.target.value !== list.name && save({ name: e.target.value.trim() }, 'renomeada')} />
        </Field>
        <Field label="Tipo" htmlFor="ls-kind">
          <Select id="ls-kind" value={list.kind} onChange={(e) => save({ kind: e.target.value as ListKind }, 'tipo alterado')}>
            {LIST_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Sistema" htmlFor="ls-sys">
          <Select id="ls-sys" value={list.system ?? ''} onChange={(e) => save({ system: e.target.value || undefined }, 'sistema alterado')}>
            <option value="">Qualquer sistema</option>
            {listSystems().map((sy) => (
              <option key={sy.id} value={sy.id}>
                {sy.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Descrição" htmlFor="ls-desc">
        <TextInput id="ls-desc" defaultValue={list.description} maxLength={5000} onBlur={(e) => e.target.value !== list.description && save({ description: e.target.value }, 'descrição')} />
      </Field>
      <Field label={`Itens (${list.items.length})`} htmlFor="ls-items" help='Um item por linha. Peso opcional: "Taverna do Javali | 3". Itens podem usar marcadores: {outra lista}, {1d6}.'>
        <TextArea id="ls-items" mono rows={14} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className={s.actions}>
        <Button variant="primary" icon="check" disabled={!dirty} onClick={() => save({ items: parseListText(text, createId) }, 'itens editados')}>
          Salvar itens
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setText(listToText(list.items))}>
            Descartar alterações
          </Button>
        )}
        <Button icon="dice" disabled={!list.items.length} onClick={() => {
            const it = weightedPick(list.items)[0];
            try {
              setSample(it ? expandTemplate(it.text, all).text : null);
            } catch (e) {
              setSample(`${it?.text ?? ''} (${(e as Error).message})`);
            }
          }}>
          Testar sorteio
        </Button>
        <Button variant="ghost" icon="download" onClick={onExport}>
          Exportar
        </Button>
        <Button variant="danger" icon="trash" onClick={onDelete}>
          Excluir
        </Button>
      </div>
      {sample !== null && (
        <p aria-live="polite" style={{ margin: 0 }}>
          <Badge tone="accent">sorteado</Badge> {sample}
        </p>
      )}
      {total > 0 && list.items.some((i) => i.weight !== 1) && (
        <p className={s.muted} style={{ margin: 0 }}>
          Peso total {total}: um item de peso 1 tem {((1 / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de chance.
        </p>
      )}
    </div>
  );
}
