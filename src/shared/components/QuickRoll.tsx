/**
 * Janela flutuante de rolagens rápidas, usando o motor de regras.
 * Mostra fórmula, dados individuais, modificadores e resultado, com histórico da sessão.
 */
import { useEffect, useRef, useState } from 'react';
import { ExpressionError, rollFormula, type RollResult } from '@/core/rules-engine';
import { Icon } from './Icon';
import { Button, TextInput } from './ui';
import s from './QuickRoll.module.css';

const PRESETS = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
const STORAGE_KEY = 'mimir.quickroll.history';

function loadHistory(): RollResult[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as RollResult[]).slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function QuickRoll({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [formula, setFormula] = useState('1d20');
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<RollResult[]>(loadHistory);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, 50)));
    } catch {
      /* armazenamento indisponível: histórico apenas em memória */
    }
  }, [history]);

  const roll = (f = formula) => {
    try {
      const r = rollFormula(f);
      setHistory((h) => [r, ...h].slice(0, 50));
      setError(null);
    } catch (e) {
      setError(e instanceof ExpressionError || e instanceof Error ? e.message : String(e));
    }
  };

  if (!open) return null;
  const last = history[0];
  return (
    <section className={s.panel} aria-label="Rolagem rápida">
      <header className={s.header}>
        <Icon name="dice" size={18} />
        <h2 className={s.title}>Rolagem rápida</h2>
        <Button variant="ghost" size="sm" icon="x" iconOnly onClick={onClose}>
          Fechar rolagem rápida
        </Button>
      </header>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          roll();
        }}
      >
        <TextInput ref={input} mono value={formula} onChange={(e) => setFormula(e.target.value)} aria-label="Fórmula" placeholder="Ex.: 2d6+3, 4d6kh3" />
        <Button type="submit" variant="primary">
          Rolar
        </Button>
      </form>
      <div className={s.presets}>
        {PRESETS.map((p) => (
          <button key={p} type="button" className={s.preset} onClick={() => (setFormula(`1${p}`), roll(`1${p}`))}>
            {p}
          </button>
        ))}
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {last && (
        <div className={s.result} aria-live="polite">
          <span className={s.total}>{last.total}</span>
          <div className={s.detail}>
            <code>{last.formula}</code>
            {last.dice.map((d, i) => (
              <span key={i}>
                {d.text}: [{d.rolls.map((r, j) => (
                  <span key={j} className={d.kept.length !== d.rolls.length && !keptAt(d, j) ? s.dropped : r === d.sides ? s.max : r === 1 ? s.min : undefined}>
                    {r}
                    {j < d.rolls.length - 1 ? ', ' : ''}
                  </span>
                ))}]
              </span>
            ))}
            {last.modifier !== 0 && <span>Modificadores: {last.modifier > 0 ? `+${last.modifier}` : last.modifier}</span>}
          </div>
        </div>
      )}
      {history.length > 1 && (
        <ol className={s.history}>
          {history.slice(1, 12).map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => (setFormula(h.formula), roll(h.formula))} title="Rolar novamente">
                <code>{h.formula}</code>
                <span className="tabular">{h.total}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {history.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => setHistory([])}>
          Limpar histórico
        </Button>
      )}
    </section>
  );
}

/** Indica se o dado na posição j foi mantido (para kh/kl). */
function keptAt(d: { rolls: number[]; kept: number[] }, j: number): boolean {
  const remaining = [...d.kept];
  for (let i = 0; i <= j; i++) {
    const idx = remaining.indexOf(d.rolls[i]!);
    if (i === j) return idx !== -1;
    if (idx !== -1) remaining.splice(idx, 1);
  }
  return false;
}
