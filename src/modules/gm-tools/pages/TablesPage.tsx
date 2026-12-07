/** Tabelas dos pacotes: consulta (todas) e rolagem (as que declaram dados ou faixas). */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { analyzeTable, rollableTables } from '@/core/gm/tables';
import { Badge, EmptyState, SearchInput } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { normalizeSearch } from '@/shared/utilities/ids';
import { TableRoller } from '../components/TableRoller';
import { useGm } from '../useGm';
import s from '../gm.module.css';

export function TablesPage() {
  const { rules } = useGm();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [onlyRollable, setOnlyRollable] = useState(true);
  const all = useMemo(() => rollableTables(rules?.tables ?? []), [rules]);
  const selectedId = params.get('t');
  const open = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('t', id);
        return n;
      },
      { replace: true },
    );

  if (!rules) return null;
  if (!rules.tables.length)
    return (
      <EmptyState icon="list" title="Nenhuma tabela">
        <p>Os pacotes ativos deste sistema não trazem tabelas. Instale ou ative um pacote em Pacotes.</p>
      </EmptyState>
    );

  const q = normalizeSearch(query);
  const rollableIds = new Set(all.map((t) => t.table.id));
  const list = rules.tables
    .filter((t) => (!onlyRollable || rollableIds.has(t.id)) && (!q || normalizeSearch(t.title).includes(q)))
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true }));
  const selected = rules.tables.find((t) => t.id === selectedId) ?? list[0];
  const rt = selected ? analyzeTable(selected) : null;

  return (
    <div className={s.twoCol} style={{ gridTemplateColumns: 'minmax(240px, 0.8fr) minmax(0, 2fr)' }}>
      <div className={s.panel}>
        <SearchInput label="Buscar tabela" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className={s.muted}>
          <input type="checkbox" checked={onlyRollable} onChange={(e) => setOnlyRollable(e.target.checked)} /> Só tabelas roláveis ({all.length} de {rules.tables.length})
        </label>
        <ul className={s.list}>
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" className={cx(s.listItem, selected?.id === t.id && s.listItemActive)} onClick={() => open(t.id)} aria-current={selected?.id === t.id}>
                <span>{t.title}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className={s.muted}>Nada encontrado.</li>}
        </ul>
      </div>
      {selected && (
        <div className={s.panel} style={{ gap: 'var(--space-3)' }}>
          <h2 className={s.panelTitle}>
            {selected.title}
            {rt ? <Badge tone="valid">rolável</Badge> : <Badge>consulta</Badge>}
          </h2>
          {rt && <TableRoller key={selected.id} rt={rt} all={all} onOpenTable={open} />}
          <div className={s.tableWrap}>
            <table className="mimir-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-sm)' }}>
              <thead>
                <tr>
                  {selected.columns.map((c, i) => (
                    <th key={i} style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', padding: '4px 6px' }}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {selected.rows.map((r, i) => (
                  <tr key={i}>
                    {r.cells.map((c, j) => (
                      <td key={j} style={{ borderBottom: '1px solid var(--border)', padding: '4px 6px', verticalAlign: 'top' }}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
