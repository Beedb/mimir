/**
 * Campo de texto em Markdown com alternância entre edição e visualização.
 * Grava ao sair do campo (uma revisão no histórico por edição, não por tecla).
 */
import { useEffect, useId, useState } from 'react';
import { Markdown } from './Markdown';
import { Button, TextArea } from './ui';
import s from './ui.module.css';

export function MarkdownField({
  label,
  value,
  onCommit,
  rows = 10,
  placeholder,
  startInPreview,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  rows?: number;
  placeholder?: string;
  startInPreview?: boolean;
}) {
  const id = useId();
  const [v, setV] = useState(value);
  const [preview, setPreview] = useState(!!startInPreview && !!value);
  useEffect(() => setV(value), [value]);
  return (
    <div className={s.stack}>
      <div className={s.row}>
        <label htmlFor={id} className={s.label}>
          {label}
        </label>
        <Button size="sm" variant="ghost" icon={preview ? 'edit' : 'eye'} onClick={() => setPreview(!preview)} aria-pressed={preview}>
          {preview ? 'Editar' : 'Visualizar'}
        </Button>
      </div>
      {preview ? (
        v.trim() ? <Markdown source={v} /> : <p className={s.muted}>Vazio.</p>
      ) : (
        <TextArea id={id} rows={rows} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)} />
      )}
    </div>
  );
}
