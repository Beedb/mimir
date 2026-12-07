/**
 * Campos que gravam ao sair (blur) — evitam uma revisão no histórico a cada tecla.
 */
import { useEffect, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { TextArea, TextInput } from '@/shared/components/uiAll';

export function CommitInput({
  value,
  onCommit,
  numeric,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string | number; onCommit: (v: string) => void; numeric?: boolean }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <TextInput
      {...rest}
      type={numeric ? 'number' : rest.type}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== String(value) && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function CommitTextArea({
  value,
  onCommit,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <TextArea {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)} />;
}
