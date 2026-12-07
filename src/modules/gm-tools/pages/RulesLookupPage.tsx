/** Consulta rápida de regras: busca em todos os assuntos do sistema, com leitura ao lado. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { entryTypeLabel, entryTypeOf } from '@/systems/registry';
import { Badge, EmptyState, Markdown, SearchInput, Select } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { normalizeSearch } from '@/shared/utilities/ids';
import { useGm } from '../useGm';
import s from '../gm.module.css';

export function RulesLookupPage() {
  const { system, rules } = useGm();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  if (!rules) return null;
  if (!rules.contents.length)
    return (
      <EmptyState icon="grimoire" title="Nenhum assunto">
        <p>Não há pacotes ativos para este sistema.</p>
      </EmptyState>
    );
  const types = [...new Set(rules.contents.map((c) => c.type))].sort();
  const q = normalizeSearch(query);
  const hits = rules.contents
    .filter((c) => (!type || c.type === type) && (!q || c.searchText.includes(q) || normalizeSearch(c.title).includes(q)))
    .map((c) => ({ c, score: normalizeSearch(c.title) === q ? 0 : normalizeSearch(c.title).startsWith(q) ? 1 : normalizeSearch(c.title).includes(q) ? 2 : 3 }))
    .sort((a, b) => a.score - b.score || a.c.title.localeCompare(b.c.title, 'pt-BR'))
    .slice(0, 100)
    .map((x) => x.c);
  const cur = rules.contents.find((c) => c.uid === selected) ?? (q ? hits[0] : undefined);
  const body = cur
    ? [cur.data.summary ?? '', ...(cur.data.sections ?? []).map((sec) => `${sec.title ? `### ${sec.title}\n\n` : ''}${sec.content ?? ''}`)].filter(Boolean).join('\n\n')
    : '';

  return (
    <div className={s.twoCol} style={{ gridTemplateColumns: 'minmax(260px, 0.9fr) minmax(0, 2fr)' }}>
      <div className={s.panel}>
        <SearchInput label="Buscar nas regras" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        <Select aria-label="Tipo de assunto" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos os tipos</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {entryTypeLabel(system, t)}
            </option>
          ))}
        </Select>
        {!q && !type && <p className={s.muted}>Digite um termo (condição, magia, item, regra…).</p>}
        {(q || type) && (
          <ul className={s.list}>
            {hits.map((c) => (
              <li key={c.uid}>
                <button type="button" className={cx(s.listItem, cur?.uid === c.uid && s.listItemActive)} onClick={() => setSelected(c.uid)}>
                  <strong>{c.title}</strong>
                  <span className={s.muted}>{entryTypeLabel(system, c.type)}</span>
                </button>
              </li>
            ))}
            {!hits.length && <li className={s.muted}>Nada encontrado.</li>}
          </ul>
        )}
      </div>
      <div className={s.panel}>
        {cur ? (
          <>
            <h2 className={s.panelTitle}>
              {cur.title}
              <span className={s.actions}>
                <Badge>{entryTypeLabel(system, cur.type)}</Badge>
                <Link to={`/regras/${system}/assunto/${encodeURIComponent(cur.uid)}`}>Abrir na biblioteca</Link>
              </span>
            </h2>
            {Object.keys(cur.data.mechanics?.fields ?? {}).length > 0 && (
              <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 'var(--space-2)', margin: 0, fontSize: 'var(--text-sm)' }}>
                {Object.entries(cur.data.mechanics!.fields!).map(([k, v]) => {
                  const text = Array.isArray(v) ? v.join(', ') : String(v);
                  const long = text.length > 120 || text.includes('\n');
                  return (
                    <div key={k} style={long ? { gridColumn: '1 / -1' } : undefined}>
                      <dt className={s.muted}>{entryTypeOf(system, cur.type)?.fields.find((f) => f.key === k)?.label ?? k}</dt>
                      <dd style={{ margin: 0 }}>{long ? <Markdown source={text} /> : text}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
            <Markdown source={body || '_Sem texto._'} />
          </>
        ) : (
          <p className={s.muted}>Escolha um assunto na lista.</p>
        )}
      </div>
    </div>
  );
}
