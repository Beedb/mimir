import { useEffect, useState } from 'react';
import type { DocumentVersionRecord } from '@/core/database/types';
import { versionText } from '@/core/documents/export';
import { FORMATS } from '@/core/documents/formats';
import { Badge, Button, Dialog, Field, Select, uiStyles } from '@/shared/components/uiAll';
import { diffLines, diffStats, MAX_DIFF_LINES, type DiffOp } from '@/shared/utilities/textDiff';
import s from '../documents.module.css';

const CONTEXT = 3;

/** Comparação de texto entre duas versões de um documento. */
export function CompareDialog({ open, onClose, versions }: { open: boolean; onClose: () => void; versions: DocumentVersionRecord[] }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [state, setState] = useState<{ loading: boolean; ops?: DiffOp[] | null; error?: string; identical?: boolean }>({ loading: false });

  useEffect(() => {
    if (!open) return;
    const sorted = [...versions].sort((x, y) => x.createdAt.localeCompare(y.createdAt));
    setA(sorted[sorted.length - 2]?.id ?? sorted[0]?.id ?? '');
    setB(sorted[sorted.length - 1]?.id ?? '');
    setState({ loading: false });
  }, [open, versions]);

  const run = async () => {
    const va = versions.find((v) => v.id === a);
    const vb = versions.find((v) => v.id === b);
    if (!va || !vb) return;
    if (va.hash === vb.hash) {
      setState({ loading: false, identical: true });
      return;
    }
    if (!FORMATS[va.format].textual || !FORMATS[vb.format].textual) {
      setState({ loading: false, error: 'Comparação de conteúdo disponível apenas para formatos com texto. Os arquivos diferem (hash diferente).' });
      return;
    }
    setState({ loading: true });
    try {
      const [ta, tb] = await Promise.all([versionText(va), versionText(vb)]);
      const la = ta.join('\n').split('\n');
      const lb = tb.join('\n').split('\n');
      if (la.length > MAX_DIFF_LINES || lb.length > MAX_DIFF_LINES) {
        setState({ loading: false, error: `Documento grande demais para comparação linha a linha (máx. ${MAX_DIFF_LINES} linhas).` });
        return;
      }
      const ops = diffLines(la, lb);
      setState({ loading: false, ops, error: ops ? undefined : 'As versões são diferentes demais para uma comparação detalhada.' });
    } catch (e) {
      setState({ loading: false, error: (e as Error).message });
    }
  };

  const stats = state.ops ? diffStats(state.ops) : null;
  return (
    <Dialog open={open} onClose={onClose} title="Comparar versões" wide footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className={uiStyles.row} style={{ alignItems: 'end', flexWrap: 'wrap' }}>
        <Field label="Versão base" htmlFor="cmp-a">
          <Select id="cmp-a" value={a} onChange={(e) => setA(e.target.value)}>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} — {v.fileName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Comparar com" htmlFor="cmp-b">
          <Select id="cmp-b" value={b} onChange={(e) => setB(e.target.value)}>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} — {v.fileName}
              </option>
            ))}
          </Select>
        </Field>
        <Button variant="primary" icon="compare" disabled={!a || !b || a === b || state.loading} onClick={() => void run()}>
          Comparar
        </Button>
      </div>
      {state.loading && <p className={s.notice}>Extraindo e comparando o texto…</p>}
      {state.identical && <p className={s.notice}>Os arquivos são idênticos (mesmo hash SHA-256).</p>}
      {state.error && <p className={s.warnText}>{state.error}</p>}
      {stats && state.ops && (
        <>
          <div className={s.stats}>
            <Badge tone="valid">+{stats.added} linha(s)</Badge>
            <Badge tone="invalid">−{stats.removed} linha(s)</Badge>
            {stats.added + stats.removed === 0 && <Badge>Mesmo texto (diferenças apenas de formatação ou imagens)</Badge>}
          </div>
          <div className={s.diff} role="region" aria-label="Diferenças">
            {state.ops.map((op, i) => {
              if (op.type === 'equal') {
                const lines = op.lines;
                if (lines.length <= CONTEXT * 2 + 1) return lines.map((l, j) => <div key={`${i}-${j}`}>{l || ' '}</div>);
                const head = i === 0 ? [] : lines.slice(0, CONTEXT);
                const tail = i === state.ops!.length - 1 ? [] : lines.slice(-CONTEXT);
                return (
                  <span key={i}>
                    {head.map((l, j) => (
                      <div key={`h${j}`}>{l || ' '}</div>
                    ))}
                    <div className={s.diffSkip}>… {lines.length - head.length - tail.length} linha(s) iguais …</div>
                    {tail.map((l, j) => (
                      <div key={`t${j}`}>{l || ' '}</div>
                    ))}
                  </span>
                );
              }
              return op.lines.map((l, j) => (
                <div key={`${i}-${j}`} className={op.type === 'add' ? s.diffAdd : s.diffRemove}>
                  {l || ' '}
                </div>
              ));
            })}
          </div>
        </>
      )}
    </Dialog>
  );
}
