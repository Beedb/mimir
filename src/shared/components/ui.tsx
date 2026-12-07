/**
 * Componentes visuais reutilizáveis do Mímir.
 */
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { cx } from '@/shared/utilities/cx';
import { Icon, type IconName } from './Icon';
import s from './ui.module.css';

// ---------- Botões ----------

type Variant = 'default' | 'primary' | 'ghost' | 'danger';

interface ButtonOwnProps {
  variant?: Variant;
  size?: 'md' | 'sm';
  icon?: IconName;
  iconOnly?: boolean;
}

function buttonClass(variant: Variant = 'default', size: 'md' | 'sm' = 'md', iconOnly = false, extra?: string) {
  return cx(s.button, variant !== 'default' && s[variant], size === 'sm' && s.small, iconOnly && s.iconOnly, extra);
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & ButtonOwnProps>(function Button(
  { variant, size, icon, iconOnly, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, iconOnly, className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 18} />}
      {iconOnly ? <span className="sr-only">{children}</span> : children}
    </button>
  );
});

export function ButtonLink({ variant, size, icon, iconOnly, className, children, ...rest }: LinkProps & ButtonOwnProps) {
  return (
    <Link className={buttonClass(variant, size, iconOnly, className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 18} />}
      {iconOnly ? <span className="sr-only">{children}</span> : children}
    </Link>
  );
}

// ---------- Cartões ----------

export function Card({ ornate, className, ...rest }: HTMLAttributes<HTMLDivElement> & { ornate?: boolean }) {
  return <div className={cx(s.card, ornate && s.ornate, className)} {...rest} />;
}

export function CardLink({ ornate, className, ...rest }: LinkProps & { ornate?: boolean }) {
  return <Link className={cx(s.card, s.cardInteractive, ornate && s.ornate, className)} {...rest} />;
}

export function CardButton({ ornate, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { ornate?: boolean }) {
  return <button type="button" className={cx(s.card, s.cardInteractive, ornate && s.ornate, className)} {...rest} />;
}

// ---------- Selos ----------

export type BadgeTone = 'default' | 'official' | 'custom' | 'homebrew' | 'valid' | 'warning' | 'invalid' | 'accent';

export function Badge({ tone = 'default', icon, children, title }: { tone?: BadgeTone; icon?: IconName; children: ReactNode; title?: string }) {
  return (
    <span className={cx(s.badge, tone !== 'default' && s[`badge-${tone}`])} title={title}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

const ORIGIN_LABEL = { official: 'Oficial', custom: 'Personalizado', homebrew: 'Homebrew' } as const;

export function OriginBadge({ origin }: { origin: keyof typeof ORIGIN_LABEL }) {
  return (
    <Badge tone={origin} icon={origin === 'official' ? 'lock' : origin === 'custom' ? 'edit' : 'feather'} title={origin === 'official' ? 'Conteúdo oficial — somente leitura' : undefined}>
      {ORIGIN_LABEL[origin]}
    </Badge>
  );
}

// ---------- Cabeçalho ----------

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className={s.pageHeader}>
      <div>
        {eyebrow && <span className={s.eyebrow}>{eyebrow}</span>}
        <h1 className={s.pageTitle}>{title}</h1>
        {subtitle && <p className={s.pageSubtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={s.pageActions}>{actions}</div>}
    </header>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className={s.eyebrow}>{children}</span>;
}

// ---------- Vazio ----------

export function EmptyState({ icon = 'eyeOfMimir', title, children, actions }: { icon?: IconName; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={s.empty}>
      <Icon name={icon} size={40} className={s.emptyIcon} />
      <p className={s.emptyTitle}>{title}</p>
      {children && <div style={{ maxWidth: '60ch' }}>{children}</div>}
      {actions && <div className={s.row} style={{ justifyContent: 'center' }}>{actions}</div>}
    </div>
  );
}

// ---------- Diálogo ----------

export function Dialog({
  title,
  open,
  onClose,
  children,
  footer,
  wide,
}: {
  title: ReactNode;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // onClose costuma ser uma função nova a cada render: guardada em ref para o
  // efeito não reexecutar (e roubar o foco do campo em edição) a cada tecla.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onClose = () => closeRef.current();
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusable = node?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])');
    (focusable ?? node)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab' && node) {
        const items = [...node.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input, select, textarea, [tabindex]:not([tabindex="-1"])')];
        if (!items.length) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={cx(s.dialog, wide && s.dialogWide)} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className={s.dialogHeader}>
          <h2 id={titleId}>{title}</h2>
          <Button variant="ghost" icon="x" iconOnly onClick={onClose} data-close>
            Fechar
          </Button>
        </div>
        <div className={s.dialogBody}>{children}</div>
        {footer && <div className={s.dialogFooter}>{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Campos ----------

export function Field({ label, help, error, children, htmlFor }: { label: ReactNode; help?: ReactNode; error?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {help && <span className={s.help}>{help}</span>}
      {error && <span className={s.error} role="alert">{error}</span>}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { mono?: boolean }>(function TextInput({ className, mono, ...rest }, ref) {
  return <input ref={ref} className={cx(s.input, mono && s.mono, className)} {...rest} />;
});

export function TextArea({ className, mono, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }) {
  return <textarea className={cx(s.input, mono && s.mono, className)} {...rest} />;
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(s.input, className)} {...rest} />;
}

export function Checkbox({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={s.checkbox}>
      <input type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}

export function SearchInput({ label = 'Pesquisar', ...rest }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <div className={s.search}>
      <Icon name="search" size={16} />
      <input type="search" aria-label={label} placeholder={label} className={s.input} {...rest} />
    </div>
  );
}

// ---------- Abas ----------

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  return (
    <div className={s.tabs} role="tablist">
      {items.map((it) => (
        <button key={it.id} type="button" role="tab" aria-selected={value === it.id} className={cx(s.tab, value === it.id && s.tabActive)} onClick={() => onChange(it.id)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Arquivos ----------

export function FileDrop({ accept, multiple, onFiles, children }: { accept?: string; multiple?: boolean; onFiles: (files: File[]) => void; children?: ReactNode }) {
  const [active, setActive] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={cx(s.dropzone, active && s.dropzoneActive)}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
      onDragOver={(e) => {
        e.preventDefault();
        setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setActive(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
    >
      <Icon name="upload" size={28} />
      {children ?? <span>Arraste um arquivo ou clique para escolher</span>}
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}

export function Divider() {
  return <hr className={s.divider} />;
}

export { s as uiStyles };
