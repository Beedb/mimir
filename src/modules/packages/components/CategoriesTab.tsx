/**
 * Editor da hierarquia Categoria → Subcategoria (o assunto é o terceiro nível).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { getDb } from '@/core/database/db';
import type { PackageRecord } from '@/core/database/types';
import { notify } from '@/core/notifications/notify';
import { systemCategories, updateManifest } from '@/core/packages/repository';
import type { Category } from '@/core/packages/schema';
import { slugify, uniqueId } from '@/core/packages/transform';
import { getSystem } from '@/systems/registry';
import { Badge, Button, Card, Checkbox, EmptyState, Field, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import s from '../packages.module.css';

export function CategoriesTab({ rec, editable }: { rec: PackageRecord; editable: boolean }) {
  const cats = rec.manifest.categories;
  const usage = useLiveQuery(async () => {
    const list = await getDb().contents.where('packageId').equals(rec.id).toArray();
    const map = new Map<string, number>();
    for (const c of list) map.set(c.category, (map.get(c.category) ?? 0) + 1);
    return map;
  }, [rec.id, rec.rev]);
  const systemCats = useLiveQuery(() => systemCategories(rec.system), [rec.system, rec.rev]) ?? [];
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const confirm = useConfirm();
  const adapter = getSystem(rec.system);

  const save = async (categories: Category[], patch: Partial<PackageRecord['manifest']> = {}) => {
    try {
      await updateManifest(rec.id, { categories, ...patch });
    } catch (e) {
      notify.error('Não foi possível salvar as categorias', (e as Error).message);
    }
  };

  const tops = cats.filter((c) => !c.parent || !cats.some((x) => x.id === c.parent)).sort(byOrder);
  const childrenOf = (id: string) => cats.filter((c) => c.parent === id).sort(byOrder);
  const ordered = tops.flatMap((t) => [t, ...childrenOf(t.id)]);

  const add = () => {
    const id = uniqueId(slugify(name), [...cats.map((c) => c.id), ...systemCats.map((c) => c.id)]);
    const maxOrder = Math.max(0, ...cats.map((c) => c.order ?? 0));
    void save([...cats, { id, name: name.trim(), ...(parent ? { parent } : {}), order: maxOrder + 1 }]);
    setName('');
  };

  const move = (cat: Category, dir: -1 | 1) => {
    const siblings = cats.filter((c) => (c.parent ?? '') === (cat.parent ?? '')).sort(byOrder);
    const i = siblings.findIndex((c) => c.id === cat.id);
    const j = i + dir;
    if (j < 0 || j >= siblings.length) return;
    const reordered = [...siblings];
    [reordered[i], reordered[j]] = [reordered[j]!, reordered[i]!];
    const orders = new Map(reordered.map((c, idx) => [c.id, (siblings[0]?.order ?? 0) + idx]));
    void save(cats.map((c) => (orders.has(c.id) ? { ...c, order: orders.get(c.id) } : c)));
  };

  const remove = async (cat: Category) => {
    const used = usage?.get(cat.id) ?? 0;
    if (used) {
      notify.warning('Categoria em uso', `${used} assunto(s) deste pacote usam "${cat.name}". Mova-os antes de excluir.`);
      return;
    }
    const kids = childrenOf(cat.id);
    const ok = await confirm({
      title: 'Excluir categoria',
      message: kids.length ? `"${cat.name}" tem ${kids.length} subcategoria(s), que passarão a ser categorias principais.` : `Excluir a categoria "${cat.name}"?`,
      danger: true,
      confirmLabel: 'Excluir',
    });
    if (!ok) return;
    void save(cats.filter((c) => c.id !== cat.id).map((c) => (c.parent === cat.id ? { ...c, parent: undefined } : c)));
  };

  const setParentOf = (cat: Category, p: string) => {
    if (p && childrenOf(cat.id).length) {
      notify.warning('Hierarquia limitada a três níveis', 'Uma categoria com subcategorias não pode virar subcategoria.');
      return;
    }
    void save(cats.map((c) => (c.id === cat.id ? { ...c, parent: p || undefined } : c)));
  };

  const applyTemplate = () => {
    const missing = (adapter?.defaultCategories ?? []).filter((d) => !cats.some((c) => c.id === d.id));
    if (!missing.length) {
      notify.info('Todas as categorias do modelo já existem.');
      return;
    }
    void save([...cats, ...structuredClone(missing)]);
    notify.success(`${missing.length} categorias adicionadas a partir do modelo ${adapter?.shortName}.`);
  };

  const removed = new Set(rec.manifest.removeCategories ?? []);
  const baseCats = systemCats.filter((c) => !c.packageIds.includes(rec.id) || c.packageIds.length > 1);

  return (
    <div className={uiStyles.stack}>
      {editable && (
        <Card>
          <div className={uiStyles.row} style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 220px' }}>
              <Field label="Nova categoria" htmlFor="cat-name">
                <TextInput id="cat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} />
              </Field>
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <Field label="Dentro de" htmlFor="cat-parent">
                <Select id="cat-parent" value={parent} onChange={(e) => setParent(e.target.value)}>
                  <option value="">— Categoria principal —</option>
                  {[...tops, ...systemCats.filter((c) => !c.parent && !cats.some((x) => x.id === c.id))].map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div style={{ marginBottom: 16 }} className={uiStyles.row}>
              <Button variant="primary" icon="plus" disabled={!name.trim()} onClick={add}>
                Adicionar
              </Button>
              {adapter?.defaultCategories.length ? (
                <Button icon="layers" onClick={applyTemplate} title="Adiciona as categorias do modelo do sistema que estiverem faltando">
                  Completar com modelo {adapter.shortName}
                </Button>
              ) : null}
            </div>
          </div>
        </Card>
      )}

      {ordered.length === 0 ? (
        <EmptyState icon="folder" title="Nenhuma categoria neste pacote">
          {rec.extends ? 'Extensões podem usar as categorias do pacote base.' : 'Crie categorias para organizar os assuntos.'}
        </EmptyState>
      ) : (
        <ul className={s.catTree}>
          {ordered.map((c) => {
            const isChild = !!c.parent && cats.some((x) => x.id === c.parent);
            return (
              <li key={c.id} className={cx(s.catItem, isChild && s.catChild)}>
                <div>
                  {editing === c.id ? (
                    <form
                      className={uiStyles.row}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(cats.map((x) => (x.id === c.id ? { ...x, name: editName.trim() || x.name } : x)));
                        setEditing(null);
                      }}
                    >
                      <TextInput value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus aria-label="Nome da categoria" style={{ maxWidth: 280 }} />
                      <Button type="submit" size="sm" variant="primary">
                        Salvar
                      </Button>
                      <Button size="sm" onClick={() => setEditing(null)}>
                        Cancelar
                      </Button>
                    </form>
                  ) : (
                    <>
                      <span className={s.catName}>{c.name}</span>
                      <span className={s.catId}>{c.id}</span> {usage?.get(c.id) ? <Badge>{usage.get(c.id)} assuntos</Badge> : null}
                      {c.parent && !isChild && <Badge tone="accent">em {c.parent} (de outro pacote)</Badge>}
                    </>
                  )}
                </div>
                {editable && editing !== c.id && (
                  <div className={uiStyles.row}>
                    <Select aria-label={`Mover ${c.name} para`} value={c.parent ?? ''} onChange={(e) => setParentOf(c, e.target.value)} style={{ width: 'auto', minHeight: 30, fontSize: 12 }}>
                      <option value="">Principal</option>
                      {[...tops, ...systemCats.filter((x) => !x.parent && !cats.some((y) => y.id === x.id))]
                        .filter((t) => t.id !== c.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            em {t.name}
                          </option>
                        ))}
                    </Select>
                    <Button size="sm" variant="ghost" icon="chevronUp" iconOnly onClick={() => move(c, -1)}>
                      Subir
                    </Button>
                    <Button size="sm" variant="ghost" icon="chevronDown" iconOnly onClick={() => move(c, 1)}>
                      Descer
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="edit"
                      iconOnly
                      onClick={() => {
                        setEditing(c.id);
                        setEditName(c.name);
                      }}
                    >
                      Renomear
                    </Button>
                    <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => void remove(c)}>
                      Excluir
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {rec.extends && editable && baseCats.length > 0 && (
        <Card>
          <h3>Ocultar categorias do pacote base</h3>
          <p className={uiStyles.muted}>Extensões podem remover categorias de outros pacotes da biblioteca, sem alterar os originais.</p>
          {baseCats.map((c) => (
            <Checkbox
              key={c.id}
              label={`${c.name} (${c.id})`}
              checked={removed.has(c.id)}
              onChange={(e) => {
                const next = new Set(removed);
                if (e.target.checked) next.add(c.id);
                else next.delete(c.id);
                void save(cats, { removeCategories: [...next] });
              }}
            />
          ))}
        </Card>
      )}
    </div>
  );
}

function byOrder(a: Category, b: Category) {
  return (a.order ?? 1e6) - (b.order ?? 1e6) || a.name.localeCompare(b.name, 'pt-BR');
}
