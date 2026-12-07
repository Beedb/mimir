import type { Reference, Section } from '@/core/packages/schema';
import { slugify, uniqueId } from '@/core/packages/transform';
import { Button, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { ReferencesEditor } from './ReferencesEditor';
import s from './editor.module.css';

function allIds(list: Section[]): string[] {
  return list.flatMap((x) => [x.id, ...allIds(x.sections ?? [])]);
}

/** Editor estruturado de seções (até três níveis), com referências por seção. */
export function SectionsEditor({
  value,
  onChange,
  sources,
  suggested,
  depth = 0,
  root,
}: {
  value: Section[];
  onChange: (v: Section[]) => void;
  sources: { id: string; title: string }[];
  suggested?: { id: string; title: string }[];
  depth?: number;
  root?: Section[];
}) {
  const all = root ?? value;
  const set = (i: number, patch: Partial<Section>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const add = (title = 'Nova seção', id?: string) => onChange([...value, { id: uniqueId(id ?? slugify(title), allIds(all)), title }]);
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <div>
      {value.map((sec, i) => (
        <div key={sec.id} className={cx(s.sectionCard, depth > 0 && s.nested)}>
          <div className={s.sectionHead}>
            <TextInput aria-label="Título da seção" value={sec.title} onChange={(e) => set(i, { title: e.target.value })} />
            <code className={uiStyles.muted} style={{ fontSize: 11 }}>
              {sec.id}
            </code>
            <Button size="sm" variant="ghost" icon="chevronUp" iconOnly onClick={() => move(i, -1)}>
              Subir
            </Button>
            <Button size="sm" variant="ghost" icon="chevronDown" iconOnly onClick={() => move(i, 1)}>
              Descer
            </Button>
            <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => onChange(value.filter((_, j) => j !== i))}>
              Remover seção
            </Button>
          </div>
          <TextArea aria-label={`Conteúdo de ${sec.title}`} value={sec.content ?? ''} onChange={(e) => set(i, { content: e.target.value || undefined })} rows={5} placeholder="Markdown" />
          <details style={{ marginTop: 8 }}>
            <summary className={uiStyles.muted}>Referências desta seção ({sec.references?.length ?? 0})</summary>
            <ReferencesEditor value={sec.references ?? []} sources={sources} onChange={(refs: Reference[]) => set(i, { references: refs.length ? refs : undefined })} />
          </details>
          {depth < 2 && (
            <div style={{ marginTop: 8 }}>
              <SectionsEditor value={sec.sections ?? []} onChange={(subs) => set(i, { sections: subs.length ? subs : undefined })} sources={sources} depth={depth + 1} root={all} />
            </div>
          )}
        </div>
      ))}
      <div className={uiStyles.row}>
        <Button size="sm" icon="plus" onClick={() => add(depth === 0 ? 'Nova seção' : 'Nova subseção')}>
          {depth === 0 ? 'Adicionar seção' : 'Adicionar subseção'}
        </Button>
        {depth === 0 &&
          suggested
            ?.filter((sg) => !value.some((v) => v.id === sg.id))
            .map((sg) => (
              <Button key={sg.id} size="sm" variant="ghost" onClick={() => add(sg.title, sg.id)}>
                + {sg.title}
              </Button>
            ))}
      </div>
    </div>
  );
}
