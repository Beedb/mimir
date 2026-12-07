import { useState } from 'react';
import type { AnnotationColor, AnnotationRecord, DocumentFormat } from '@/core/database/types';
import { deleteAnnotation, updateAnnotation } from '@/core/documents/repository';
import { Button, Icon, TextArea } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { locatorLabel } from './locators';
import { HIGHLIGHT_COLORS } from './types';
import s from './reader.module.css';

export const COLOR_VALUE: Record<AnnotationColor, string> = {
  gold: '#e3c24f',
  red: '#e0505c',
  green: '#4fbf74',
  blue: '#5a96ef',
};
const COLOR_LABEL: Record<AnnotationColor, string> = { gold: 'Dourado', red: 'Vermelho', green: 'Verde', blue: 'Azul' };

export function ColorPicker({ value, onChange }: { value: AnnotationColor; onChange: (c: AnnotationColor) => void }) {
  return (
    <span className={s.colors} role="group" aria-label="Cor do destaque">
      {HIGHLIGHT_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className={s.colorDot}
          style={{ background: COLOR_VALUE[c] }}
          aria-pressed={value === c}
          title={COLOR_LABEL[c]}
          aria-label={COLOR_LABEL[c]}
          onClick={() => onChange(c)}
        />
      ))}
    </span>
  );
}

export function AnnotationsPanel({
  annotations,
  format,
  locationLabel,
  focusId,
  onSelect,
  onAddNote,
}: {
  annotations: AnnotationRecord[];
  format: DocumentFormat;
  locationLabel: string;
  focusId?: string;
  onSelect: (a: AnnotationRecord) => void;
  onAddNote: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const sorted = [...annotations].sort(
    (a, b) =>
      (a.locator.page ?? a.locator.chapter ?? 0) - (b.locator.page ?? b.locator.chapter ?? 0) || (a.locator.scroll ?? 0) - (b.locator.scroll ?? 0) || a.createdAt.localeCompare(b.createdAt),
  );
  return (
    <>
      <h2 className={s.panelTitle}>Anotações</h2>
      <form
        className={s.note}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          await onAddNote(text.trim());
          setText('');
        }}
      >
        <TextArea aria-label={`Nova anotação em ${locationLabel}`} rows={3} placeholder={`Anotar em ${locationLabel}…`} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="sm" icon="note" disabled={!text.trim()} style={{ marginTop: 6 }}>
          Adicionar anotação
        </Button>
      </form>
      {!sorted.length && <p className={s.small} style={{ marginTop: 'var(--space-3)', whiteSpace: 'normal' }}>Nenhuma anotação nesta versão. Selecione um trecho e use “Destacar”, ou crie um marcador.</p>}
      <div className={s.annList}>
        {sorted.map((a) => (
          <div
            key={a.id}
            className={cx(s.ann, focusId === a.id && s.annFocus)}
            style={{ ['--ann-color' as string]: a.kind === 'highlight' ? COLOR_VALUE[a.color ?? 'gold'] : undefined }}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(a)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), onSelect(a))}
          >
            <div className={s.annHead}>
              <Icon name={a.kind === 'bookmark' ? 'bookmark' : a.kind === 'highlight' ? 'highlighter' : 'note'} size={14} />
              <span>{locatorLabel(format, a.locator)}</span>
              <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                {a.kind === 'highlight' && <ColorPicker value={a.color ?? 'gold'} onChange={(color) => void updateAnnotation(a.id, { color })} />}
                <Button
                  size="sm"
                  variant="ghost"
                  iconOnly
                  icon="edit"
                  onClick={() => {
                    setEditing(a.id);
                    setDraft(a.comment ?? '');
                  }}
                >
                  Editar comentário
                </Button>
                <Button size="sm" variant="ghost" iconOnly icon="trash" onClick={() => void deleteAnnotation(a.id)}>
                  Excluir anotação
                </Button>
              </span>
            </div>
            {a.quote && <div className={s.annQuote}>“{a.quote.length > 400 ? `${a.quote.slice(0, 400)}…` : a.quote}”</div>}
            {editing === a.id ? (
              <div onClick={(e) => e.stopPropagation()}>
                <TextArea aria-label="Comentário" rows={3} value={draft} maxLength={20000} onChange={(e) => setDraft(e.target.value)} autoFocus />
                <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      await updateAnnotation(a.id, { comment: draft });
                      setEditing(null);
                    }}
                  >
                    Salvar
                  </Button>
                  <Button size="sm" onClick={() => setEditing(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              a.comment && <div className={s.annComment}>{a.comment}</div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
