/**
 * Fontes (livros e suplementos) citadas pelas referências dos assuntos.
 */
import { useState } from 'react';
import type { PackageRecord } from '@/core/database/types';
import { notify } from '@/core/notifications/notify';
import { updateManifest } from '@/core/packages/repository';
import type { MimirPackage } from '@/core/packages/schema';
import { slugify, uniqueId } from '@/core/packages/transform';
import { Button, Card, EmptyState, Field, TextInput, uiStyles } from '@/shared/components/uiAll';
import s from '../packages.module.css';

type Source = MimirPackage['sources'][number];

export function SourcesTab({ rec, editable }: { rec: PackageRecord; editable: boolean }) {
  const sources = rec.manifest.sources;
  const [draft, setDraft] = useState<Partial<Source>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

  const save = async (next: Source[]) => {
    try {
      await updateManifest(rec.id, { sources: next });
      return true;
    } catch (e) {
      notify.error('Não foi possível salvar as fontes', (e as Error).message);
      return false;
    }
  };

  const submit = async () => {
    if (!draft.title?.trim()) return;
    const clean: Source = {
      id: editingId ?? uniqueId(slugify(draft.abbreviation || draft.title), sources.map((x) => x.id)),
      title: draft.title.trim(),
      ...(draft.abbreviation ? { abbreviation: draft.abbreviation } : {}),
      ...(draft.edition ? { edition: draft.edition } : {}),
      ...(draft.publisher ? { publisher: draft.publisher } : {}),
      ...(draft.year ? { year: Number(draft.year) } : {}),
    };
    const next = editingId ? sources.map((x) => (x.id === editingId ? clean : x)) : [...sources, clean];
    if (await save(next)) {
      setDraft({});
      setEditingId(null);
    }
  };

  return (
    <div className={uiStyles.stack}>
      {editable && (
        <Card>
          <h3>{editingId ? 'Editar fonte' : 'Nova fonte'}</h3>
          <div className={s.formGrid}>
            <Field label="Título" htmlFor="src-title">
              <TextInput id="src-title" value={draft.title ?? ''} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Nome do livro ou suplemento" />
            </Field>
            <Field label="Abreviação" htmlFor="src-abbr">
              <TextInput id="src-abbr" value={draft.abbreviation ?? ''} onChange={(e) => setDraft({ ...draft, abbreviation: e.target.value })} />
            </Field>
            <Field label="Edição" htmlFor="src-ed">
              <TextInput id="src-ed" value={draft.edition ?? ''} onChange={(e) => setDraft({ ...draft, edition: e.target.value })} />
            </Field>
            <Field label="Editora" htmlFor="src-pub">
              <TextInput id="src-pub" value={draft.publisher ?? ''} onChange={(e) => setDraft({ ...draft, publisher: e.target.value })} />
            </Field>
            <Field label="Ano" htmlFor="src-year">
              <TextInput id="src-year" type="number" value={draft.year ?? ''} onChange={(e) => setDraft({ ...draft, year: e.target.value ? Number(e.target.value) : undefined })} />
            </Field>
          </div>
          <div className={uiStyles.row}>
            <Button variant="primary" icon={editingId ? 'check' : 'plus'} disabled={!draft.title?.trim()} onClick={() => void submit()}>
              {editingId ? 'Salvar fonte' : 'Adicionar fonte'}
            </Button>
            {editingId && (
              <Button
                onClick={() => {
                  setEditingId(null);
                  setDraft({});
                }}
              >
                Cancelar
              </Button>
            )}
          </div>
        </Card>
      )}
      {sources.length === 0 ? (
        <EmptyState icon="book" title="Nenhuma fonte cadastrada">
          As fontes identificam livros e suplementos citados nas referências dos assuntos.
        </EmptyState>
      ) : (
        <table className={uiStyles.table}>
          <thead>
            <tr>
              <th>Fonte</th>
              <th>Id</th>
              <th>Edição</th>
              <th>Editora / ano</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sources.map((src) => (
              <tr key={src.id}>
                <td>
                  {src.title}
                  {src.abbreviation && <span className={uiStyles.muted}> ({src.abbreviation})</span>}
                </td>
                <td>
                  <code>{src.id}</code>
                </td>
                <td>{src.edition ?? '—'}</td>
                <td>{[src.publisher, src.year].filter(Boolean).join(', ') || '—'}</td>
                <td>
                  {editable && (
                    <div className={uiStyles.row}>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="edit"
                        iconOnly
                        onClick={() => {
                          setEditingId(src.id);
                          setDraft(src);
                        }}
                      >
                        Editar
                      </Button>
                      <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => void save(sources.filter((x) => x.id !== src.id))}>
                        Remover
                      </Button>
                    </div>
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
