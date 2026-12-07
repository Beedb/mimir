/**
 * Seleção de assuntos do pacote (raça, classe, poder, item…) com busca e prévia.
 */
import { useMemo, useState } from 'react';
import type { ResolvedContent } from '@/core/packages/repository';
import { entryTypeLabel } from '@/systems/registry';
import { Badge, Button, Dialog, OriginBadge, SearchInput, uiStyles } from '@/shared/components/uiAll';
import { normalizeSearch } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import s from '../characters.module.css';

export function ContentList({
  contents,
  selected,
  onSelect,
  label = 'Buscar',
  emptyText = 'Nenhum assunto disponível nos pacotes ativos.',
}: {
  contents: ResolvedContent[];
  selected?: string;
  onSelect: (rc: ResolvedContent) => void;
  label?: string;
  emptyText?: string;
}) {
  const [query, setQuery] = useState('');
  const q = normalizeSearch(query);
  const list = useMemo(
    () => contents.filter((c) => !q || normalizeSearch(`${c.title} ${c.data.summary ?? ''} ${(c.data.tags ?? []).join(' ')}`).includes(q)),
    [contents, q],
  );
  return (
    <div className={s.picker}>
      <SearchInput label={label} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrar…" />
      {contents.length === 0 ? (
        <p className={uiStyles.muted}>{emptyText}</p>
      ) : (
        <ul className={s.pickList} role="listbox" aria-label={label}>
          {list.slice(0, 300).map((c) => (
            <li key={c.uid}>
              <button
                type="button"
                role="option"
                aria-selected={selected === c.uid}
                className={cx(s.pickItem, selected === c.uid && s.pickItemActive)}
                onClick={() => onSelect(c)}
              >
                <span className={s.pickTitle}>
                  {c.title} {c.origin !== 'official' && <OriginBadge origin={c.origin} />}
                  {(c.data.tags ?? []).slice(0, 3).map((t) => (
                    <Badge key={t}>{t}</Badge>
                  ))}
                </span>
                {c.data.summary && <span className={s.pickSummary}>{c.data.summary}</span>}
              </button>
            </li>
          ))}
          {list.length > 300 && <li className={uiStyles.muted}>Mostrando 300 de {list.length}. Refine a busca.</li>}
        </ul>
      )}
    </div>
  );
}

export function ContentPickerDialog({
  open,
  onClose,
  title,
  contents,
  onPick,
  system,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  contents: ResolvedContent[];
  onPick: (rc: ResolvedContent) => void;
  system: string;
}) {
  const [picked, setPicked] = useState<ResolvedContent | null>(null);
  return (
    <Dialog
      title={title}
      open={open}
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={!picked}
            onClick={() => {
              if (picked) onPick(picked);
              setPicked(null);
            }}
          >
            Adicionar
          </Button>
        </>
      }
    >
      <ContentList contents={contents} selected={picked?.uid} onSelect={setPicked} label={`Buscar em ${title.toLowerCase()}`} />
      {picked && (
        <p className={uiStyles.muted}>
          Selecionado: <strong>{picked.title}</strong> ({entryTypeLabel(system, picked.type)})
        </p>
      )}
    </Dialog>
  );
}
