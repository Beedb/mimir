import { useEffect, useState } from 'react';
import { Button, Dialog, Field, TextInput } from '@/shared/components/uiAll';

/** Diálogo simples para pedir um nome (pastas, versões). */
export function NameDialog({
  open,
  title,
  label,
  initial = '',
  confirmLabel = 'Salvar',
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  label: string;
  initial?: string;
  confirmLabel?: string;
  onClose: () => void;
  onSubmit: (value: string) => void | Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);
  const submit = async () => {
    if (!value.trim()) return;
    await onSubmit(value.trim());
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!value.trim()} onClick={() => void submit()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label={label} htmlFor="name-dialog-input">
          <TextInput id="name-dialog-input" value={value} maxLength={120} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}
