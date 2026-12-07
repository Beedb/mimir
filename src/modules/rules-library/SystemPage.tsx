/**
 * Página de um sistema: menu lateral de categorias + painel (inicial, categoria ou busca).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { recordSearch } from '@/core/settings/service';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, CardLink, EmptyState, Icon, PageHeader, SearchInput, Select, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { normalizeSearch } from '@/shared/utilities/ids';
import { SubjectCard } from './components/SubjectCard';
import { useSystemLibrary } from './useSystemLibrary';
import s from './library.module.css';

export function SystemPage() {
  const { systemId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const cat = params.get('cat') ?? '';
  const q = params.get('q') ?? '';
  const type = params.get('tipo') ?? '';
  const all = params.get('todos') === '1';
  const [query, setQuery] = useState(q);
  const [menuOpen, setMenuOpen] = useState(true);
  const lib = useSystemLibrary(systemId);
  const system = resolveSystem(systemId);
  const { settings } = useSettings();
  const recents = useLiveQuery(
    async () => (await getDb().recents.where('kind').equals('rule').reverse().sortBy('at')).filter((r) => lib?.contents.some((c) => c.uid === r.targetId)).slice(0, 8),
    [lib?.contents],
  );

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === 'q' });
  };

  const categories = lib?.categories ?? [];
  const tops = categories.filter((c) => !c.parent || !categories.some((x) => x.id === c.parent));
  const childrenOf = (id: string) => categories.filter((c) => c.parent === id);
  const current = categories.find((c) => c.id === cat);

  const results = useMemo(() => {
    if (!lib) return [];
    const n = normalizeSearch(q.trim());
    const inCat = cat ? new Set([cat, ...categories.filter((c) => c.parent === cat).map((c) => c.id)]) : null;
    return lib.contents.filter(
      (c) =>
        (!inCat || inCat.has(c.category)) &&
        (!type || c.type === type) &&
        (!n || (settings.search.searchInContent ? c.searchText.includes(n) : normalizeSearch(c.title).includes(n))),
    );
  }, [lib, q, cat, type, categories, settings.search.searchInContent]);

  if (!lib) return null;
  const types = [...new Set(lib.contents.map((c) => c.type))];
  const showPanel = !cat && !q && !type && !all;
  const canCreate = lib.editablePackages.length > 0 && system.status === 'ativo';

  const submitSearch = (value: string) => {
    setParam('q', value);
    void recordSearch(value);
  };

  return (
    <>
      <PageHeader
        eyebrow="Biblioteca de Regras"
        title={system.name}
        subtitle={system.description}
        actions={
          <>
            <Button variant="ghost" icon={menuOpen ? 'chevronLeft' : 'list'} onClick={() => setMenuOpen((v) => !v)}>
              {menuOpen ? 'Ocultar menu' : 'Mostrar menu'}
            </Button>
            {canCreate ? (
              <ButtonLink to={`/regras/${systemId}/novo${cat ? `?cat=${cat}` : ''}`} variant="primary" icon="plus">
                Novo assunto
              </ButtonLink>
            ) : (
              <ButtonLink to="/pacotes" icon="cabinet">
                Pacotes
              </ButtonLink>
            )}
          </>
        }
      />
      <div className={cx(s.layout, !menuOpen && s.layoutCollapsed)}>
        {menuOpen && (
          <nav className={s.sideMenu} aria-label="Categorias">
            <div className={s.menuHead}>Categorias</div>
            <ul className={s.menuList}>
              <li>
                <button type="button" className={cx(s.menuItem, showPanel && s.menuItemActive)} onClick={() => setParams({})}>
                  <span>Início</span>
                </button>
              </li>
              <li>
                <button type="button" className={cx(s.menuItem, !cat && !showPanel && s.menuItemActive)} onClick={() => setParams({ todos: '1' })}>
                  <span>Todos os assuntos</span>
                  <span className={s.count}>{lib.contents.length}</span>
                </button>
              </li>
              {tops.map((c) => (
                <li key={c.id}>
                  <button type="button" className={cx(s.menuItem, cat === c.id && s.menuItemActive)} onClick={() => setParam('cat', c.id)}>
                    <span>{c.name}</span>
                    <span className={s.count}>{lib.countByCategory.get(c.id) ?? 0}</span>
                  </button>
                  {childrenOf(c.id).length > 0 && (
                    <ul className={s.menuSub}>
                      {childrenOf(c.id).map((sub) => (
                        <li key={sub.id}>
                          <button type="button" className={cx(s.menuItem, cat === sub.id && s.menuItemActive)} onClick={() => setParam('cat', sub.id)}>
                            <span>{sub.name}</span>
                            <span className={s.count}>{lib.countByCategory.get(sub.id) ?? 0}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div>
          <form
            className={s.toolbar}
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(query);
            }}
          >
            <div style={{ flex: '1 1 260px' }}>
              <SearchInput label={`Pesquisar em ${system.shortName}`} value={query} onChange={(e) => setQuery(e.target.value)} list="mimir-search-history" />
              <datalist id="mimir-search-history">
                {settings.search.history.map((h) => (
                  <option key={h} value={h} />
                ))}
              </datalist>
            </div>
            {types.length > 1 && (
              <Select aria-label="Tipo" value={type} onChange={(e) => setParam('tipo', e.target.value)} style={{ width: 'auto' }}>
                <option value="">Todos os tipos</option>
                {types.map((t) => (
                  <option key={t} value={t}>
                    {system.entryTypes.find((x) => x.id === t)?.plural ?? t}
                  </option>
                ))}
              </Select>
            )}
            {(q || type || cat || all) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setQuery('');
                  setParams({});
                }}
              >
                Limpar
              </Button>
            )}
          </form>

          {showPanel ? (
            <HomePanel
              systemId={systemId}
              tops={tops.map((t) => ({ ...t, count: lib.countByCategory.get(t.id) ?? 0, subs: childrenOf(t.id).length }))}
              total={lib.contents.length}
              packages={lib.packages.length}
              recents={recents ?? []}
              onPick={(id) => setParam('cat', id)}
            />
          ) : (
            <>
              {current && (
                <div style={{ marginBottom: 16 }}>
                  <h2 style={{ marginBottom: 4 }}>{current.name}</h2>
                  {current.description && <p className={uiStyles.muted}>{current.description}</p>}
                  {childrenOf(current.id).length > 0 && (
                    <div className={s.chips}>
                      {childrenOf(current.id).map((sub) => (
                        <button key={sub.id} type="button" className={s.chip} onClick={() => setParam('cat', sub.id)}>
                          {sub.name} <span className={s.count}>{lib.countByCategory.get(sub.id) ?? 0}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <p className={uiStyles.muted}>{results.length} assunto(s)</p>
              {results.length === 0 ? (
                <EmptyState icon="search" title="Nenhum assunto encontrado">
                  {lib.contents.length === 0 ? 'Este sistema ainda não tem assuntos. Adicione pelo armário de pacotes.' : 'Tente outros termos ou outra categoria.'}
                </EmptyState>
              ) : (
                <div className={uiStyles.grid}>
                  {results.map((c) => (
                    <SubjectCard key={c.uid} content={c} showOrigin={settings.rules.showOriginBadges} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

function HomePanel({
  systemId,
  tops,
  total,
  packages,
  recents,
  onPick,
}: {
  systemId: string;
  tops: { id: string; name: string; description?: string; count: number; subs: number }[];
  total: number;
  packages: number;
  recents: { id: string; targetId: string; label: string }[];
  onPick: (id: string) => void;
}) {
  if (packages === 0) {
    return (
      <EmptyState icon="cabinet" title="Nenhum pacote deste sistema" actions={<ButtonLink to="/pacotes" variant="primary" icon="plus">Criar ou importar pacote</ButtonLink>}>
        <p>A biblioteca é preenchida pelos pacotes. Crie um a partir do modelo de estrutura e adicione os assuntos aos poucos.</p>
      </EmptyState>
    );
  }
  return (
    <div className={uiStyles.stack}>
      <div className={uiStyles.row}>
        <Badge icon="scroll">{total} assuntos</Badge>
        <Badge icon="package">{packages} pacote(s)</Badge>
      </div>
      {recents.length > 0 && (
        <div>
          <h3 className={s.sectionTitle}>
            <Icon name="history" size={16} /> Consultados recentemente
          </h3>
          <div className={s.chips}>
            {recents.map((r) => (
              <Link key={r.id} className={s.chip} to={`/regras/${systemId}/assunto/${encodeURIComponent(r.targetId)}`}>
                {r.label}
              </Link>
            ))}
          </div>
        </div>
      )}
      <div className={uiStyles.grid}>
        {tops.map((t) => (
          <CardLink key={t.id} to={`/regras/${systemId}?cat=${t.id}`} className={s.categoryCard} onClick={(e) => (e.preventDefault(), onPick(t.id))}>
            <h3 className={s.categoryName}>{t.name}</h3>
            {t.description && <p className={uiStyles.muted}>{t.description}</p>}
            <span className={s.count}>
              {t.count} assunto(s){t.subs ? ` · ${t.subs} subcategoria(s)` : ''}
            </span>
          </CardLink>
        ))}
      </div>
    </div>
  );
}
