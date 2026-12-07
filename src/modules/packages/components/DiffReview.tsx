/**
 * Revisão de alterações entre versões de um pacote, com aceite individual.
 */
import { useMemo, useState } from 'react';
import type { PackageChange, PackageDiff } from '@/core/packages/diff';
import { Badge, Button, uiStyles } from '@/shared/components/ui';
import { canonicalJson } from '@/shared/utilities/canonical';
import s from '../packages.module.css';

const KIND_LABEL = { added: 'Adicionado', removed: 'Removido', modified: 'Modificado' } as const;
const KIND_TONE = { added: 'valid', removed: 'invalid', modified: 'warning' } as const;
const SCOPE_LABEL = { entry: 'Assunto', category: 'Categoria', source: 'Fonte', rules: 'Regras', metadata: 'Pacote' } as const;

export function DiffReview({
  diff,
  decisions,
  onChange,
  readOnly,
}: {
  diff: PackageDiff;
  decisions?: Record<string, boolean>;
  onChange?: (d: Record<string, boolean>) => void;
  readOnly?: boolean;
}) {
  const [filter, setFilter] = useState<'all' | PackageChange['kind']>('all');
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => diff.changes.filter((c) => filter === 'all' || c.kind === filter), [diff, filter]);
  const setAll = (v: boolean) => onChange?.(Object.fromEntries(diff.changes.map((c) => [c.key, v])));

  if (!diff.changes.length) return <p className={uiStyles.muted}>Nenhuma diferença encontrada.</p>;

  return (
    <div className={uiStyles.stack}>
      <div className={uiStyles.row}>
        <Badge tone="valid">{diff.summary.added} adicionados</Badge>
        <Badge tone="warning">{diff.summary.modified} modificados</Badge>
        <Badge tone="invalid">{diff.summary.removed} removidos</Badge>
        <span style={{ flex: 1 }} />
        <select className={uiStyles.input} style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filtrar alterações">
          <option value="all">Todas</option>
          <option value="added">Adicionadas</option>
          <option value="modified">Modificadas</option>
          <option value="removed">Removidas</option>
        </select>
        {!readOnly && (
          <>
            <Button size="sm" onClick={() => setAll(true)}>
              Aceitar todas
            </Button>
            <Button size="sm" onClick={() => setAll(false)}>
              Rejeitar todas
            </Button>
          </>
        )}
      </div>
      <ul className={s.changeList}>
        {list.map((c) => (
          <li key={c.key} className={s.change}>
            <div className={s.changeHead}>
              {!readOnly && (
                <input
                  type="checkbox"
                  aria-label={`Aceitar: ${c.label}`}
                  checked={decisions?.[c.key] !== false}
                  onChange={(e) => onChange?.({ ...decisions, [c.key]: e.target.checked })}
                />
              )}
              <Badge tone={KIND_TONE[c.kind]}>{KIND_LABEL[c.kind]}</Badge>
              <span className={s.changeScope}>{SCOPE_LABEL[c.scope]}</span>
              <strong className={s.changeLabel}>{c.label}</strong>
              <code className={s.changeId}>{c.id}</code>
              {c.conflictsWithLocal && (
                <Badge tone="accent" icon="alert" title="Você personalizou este item. Por padrão, sua versão é preservada.">
                  Personalizado localmente
                </Badge>
              )}
              {c.fields && <span className={uiStyles.muted}>campos: {c.fields.join(', ')}</span>}
              <Button size="sm" variant="ghost" onClick={() => setOpen(open === c.key ? null : c.key)} aria-expanded={open === c.key}>
                {open === c.key ? 'Ocultar' : 'Detalhes'}
              </Button>
            </div>
            {open === c.key && <ChangeDetail change={c} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChangeDetail({ change }: { change: PackageChange }) {
  const fmt = (v: unknown) => (v === undefined ? '—' : JSON.stringify(JSON.parse(canonicalJson(v)), null, 2));
  if (change.kind === 'modified' && change.fields && change.before && change.after) {
    const b = change.before as Record<string, unknown>;
    const a = change.after as Record<string, unknown>;
    return (
      <div className={s.diffGrid}>
        {change.fields.map((f) => (
          <div key={f} className={s.diffRow}>
            <span className={s.diffField}>{f}</span>
            <pre className={s.diffBefore}>{fmt(b[f])}</pre>
            <pre className={s.diffAfter}>{fmt(a[f])}</pre>
          </div>
        ))}
      </div>
    );
  }
  return <pre className={change.kind === 'removed' ? s.diffBefore : s.diffAfter}>{fmt(change.kind === 'removed' ? change.before : change.after)}</pre>;
}
