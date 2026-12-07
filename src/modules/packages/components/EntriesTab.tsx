import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDb } from '@/core/database/db';
import type { PackageRecord } from '@/core/database/types';
import { entryTypeLabel } from '@/systems/registry';
import { Badge, ButtonLink, EmptyState, OriginBadge, SearchInput, uiStyles } from '@/shared/components/uiAll';
import { normalizeSearch } from '@/shared/utilities/ids';

export function EntriesTab({ rec, editable }: { rec: PackageRecord; editable: boolean }) {
  const contents = useLiveQuery(() => getDb().contents.where('packageId').equals(rec.id).toArray(), [rec.id, rec.rev]);
  const [q, setQ] = useState('');
  const catName = useMemo(() => new Map(rec.manifest.categories.map((c) => [c.id, c.name])), [rec.manifest.categories]);
  const list = useMemo(() => {
    const n = normalizeSearch(q.trim());
    return (contents ?? []).filter((c) => !n || c.searchText.includes(n)).sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }, [contents, q]);
  const link = (uid: string) => `/regras/${rec.system}/assunto/${encodeURIComponent(uid)}`;

  return (
    <div className={uiStyles.stack}>
      <div className={uiStyles.row}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <SearchInput label="Pesquisar assuntos deste pacote" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {editable && (
          <ButtonLink to={`/regras/${rec.system}/novo?pacote=${encodeURIComponent(rec.id)}`} variant="primary" icon="plus">
            Novo assunto
          </ButtonLink>
        )}
      </div>
      {contents && contents.length === 0 ? (
        <EmptyState icon="scroll" title="Nenhum assunto neste pacote">
          {editable ? 'Adicione assuntos com o editor simples ou estruturado.' : 'Este pacote não contém assuntos.'}
        </EmptyState>
      ) : (
        <table className={uiStyles.table}>
          <thead>
            <tr>
              <th>Assunto</th>
              <th>Tipo</th>
              <th>Categoria</th>
              <th>Origem</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.uid}>
                <td>
                  <Link to={link(c.uid)}>{c.title}</Link>
                  {c.overrides && (
                    <>
                      {' '}
                      <Badge icon="layers" title={`Substitui ${c.overrides}`}>
                        Substitui
                      </Badge>
                    </>
                  )}
                  {c.locallyModified && (
                    <>
                      {' '}
                      <Badge tone="accent">Alterado localmente</Badge>
                    </>
                  )}
                </td>
                <td>{entryTypeLabel(c.system, c.type)}</td>
                <td>{catName.get(c.category) ?? c.category}</td>
                <td>
                  <OriginBadge origin={c.origin} />
                </td>
                <td>
                  {editable && (c.origin !== 'official' || rec.authoring) && (
                    <ButtonLink size="sm" variant="ghost" icon="edit" iconOnly to={`/regras/${rec.system}/editar/${encodeURIComponent(c.uid)}`}>
                      Editar
                    </ButtonLink>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
