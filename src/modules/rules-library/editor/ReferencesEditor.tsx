import type { Reference } from '@/core/packages/schema';
import { Button, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import s from './editor.module.css';

/** Lista editável de referências (livro, capítulo, seção, página, edição). */
export function ReferencesEditor({
  value,
  onChange,
  sources,
}: {
  value: Reference[];
  onChange: (v: Reference[]) => void;
  sources: { id: string; title: string }[];
}) {
  const set = (i: number, patch: Partial<Reference>) => onChange(value.map((r, j) => (j === i ? clean({ ...r, ...patch }) : r)));
  return (
    <div className={uiStyles.stack}>
      {value.map((r, i) => (
        <div key={i} className={s.refRow}>
          <Select aria-label="Fonte" value={r.source} onChange={(e) => set(i, { source: e.target.value })}>
            {!sources.some((x) => x.id === r.source) && <option value={r.source}>{r.source} (não cadastrada)</option>}
            {sources.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </Select>
          <TextInput aria-label="Capítulo" placeholder="Capítulo" value={r.chapter ?? ''} onChange={(e) => set(i, { chapter: e.target.value })} />
          <TextInput aria-label="Seção" placeholder="Seção" value={r.section ?? ''} onChange={(e) => set(i, { section: e.target.value })} />
          <TextInput
            aria-label="Página"
            placeholder="Pág."
            value={r.page ?? ''}
            onChange={(e) => set(i, { page: e.target.value === '' ? undefined : /^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value })}
          />
          <TextInput aria-label="Edição" placeholder="Edição" value={r.edition ?? ''} onChange={(e) => set(i, { edition: e.target.value })} />
          <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => onChange(value.filter((_, j) => j !== i))}>
            Remover referência
          </Button>
        </div>
      ))}
      <div>
        <Button size="sm" icon="plus" disabled={!sources.length} onClick={() => onChange([...value, { source: sources[0]!.id }])}>
          Adicionar referência
        </Button>
        {!sources.length && <span className={uiStyles.help}> Cadastre fontes na aba "Fontes" do pacote para criar referências.</span>}
      </div>
    </div>
  );
}

function clean(r: Reference): Reference {
  const out: Record<string, unknown> = { source: r.source };
  for (const [k, v] of Object.entries(r)) if (k !== 'source' && v !== '' && v !== undefined) out[k] = v;
  return out as Reference;
}
