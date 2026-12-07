import { Select } from '@/shared/components/uiAll';
import type { FolderNode } from '../useLibraryData';

/** Seletor de pasta com a árvore indentada. */
export function FolderSelect({
  id,
  folders,
  value,
  onChange,
  rootLabel = 'Sem pasta',
  exclude,
}: {
  id?: string;
  folders: FolderNode[];
  value: string | null;
  onChange: (id: string | null) => void;
  rootLabel?: string;
  /** Pastas que não podem ser escolhidas (ex.: a própria pasta e suas filhas). */
  exclude?: Set<string>;
}) {
  return (
    <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{rootLabel}</option>
      {folders
        .filter((f) => !exclude?.has(f.id))
        .map((f) => (
          <option key={f.id} value={f.id}>
            {`${'   '.repeat(f.depth)}${f.depth ? '└ ' : ''}${f.name}`}
          </option>
        ))}
    </Select>
  );
}
