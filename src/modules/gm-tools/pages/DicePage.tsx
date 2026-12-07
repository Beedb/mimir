/** Rolador de dados do mestre: fórmulas, repetição, rótulos e histórico. */
import { useEffect, useState } from 'react';
import { ExpressionError, rollFormula, type RollResult } from '@/core/rules-engine';
import { Button, Field, TextInput } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import s from '../gm.module.css';

const KEY = 'mimir.gm.dice';
const PRESETS = ['1d4', '1d6', '1d8', '1d10', '1d12', '1d20', '1d100', '2d20kh1', '2d20kl1', '4d6kh3', '3d6'];

function load(): RollResult[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as RollResult[]).slice(0, 200);
  } catch {
    return [];
  }
}

export function DicePage() {
  const [formula, setFormula] = useState('1d20');
  const [label, setLabel] = useState('');
  const [times, setTimes] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<RollResult[]>(load);
  const [batch, setBatch] = useState<RollResult[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(history.slice(0, 200)));
    } catch {
      /* armazenamento indisponível: histórico apenas em memória */
    }
  }, [history]);

  const roll = (f = formula) => {
    try {
      const n = Math.max(1, Math.min(100, times));
      const out = Array.from({ length: n }, () => rollFormula(f, { label: label.trim() || undefined }));
      setBatch(out);
      setHistory((h) => [...out.slice().reverse(), ...h].slice(0, 200));
      setError(null);
    } catch (e) {
      setError(e instanceof ExpressionError || e instanceof Error ? e.message : String(e));
    }
  };
  const sum = batch.reduce((a, r) => a + r.total, 0);

  return (
    <div className={s.twoCol}>
      <div className={s.panel}>
        <h2 className={s.panelTitle}>Rolar</h2>
        <form
          className={s.formGrid}
          onSubmit={(e) => {
            e.preventDefault();
            roll();
          }}
        >
          <Field label="Fórmula" htmlFor="gm-dice-f" help="Ex.: 2d6+3, 4d6kh3, 2d20kl1, 1d8+1d6.">
            <TextInput id="gm-dice-f" mono value={formula} onChange={(e) => setFormula(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Rótulo (opcional)" htmlFor="gm-dice-l">
            <TextInput id="gm-dice-l" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Ex.: dano do ogro" />
          </Field>
          <Field label="Vezes" htmlFor="gm-dice-n">
            <TextInput id="gm-dice-n" type="number" min={1} max={100} value={times} onChange={(e) => setTimes(Number(e.target.value) || 1)} />
          </Field>
          <Button type="submit" variant="primary" icon="dice">
            Rolar
          </Button>
        </form>
        <div className={s.presets}>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              className={s.preset}
              onClick={() => {
                setFormula(p);
                roll(p);
              }}
            >
              {p}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--invalid, var(--accent))', margin: 0 }}>
            {error}
          </p>
        )}
        {batch.length > 0 && (
          <div aria-live="polite" className={s.result}>
            {batch.length === 1 ? (
              <RollView r={batch[0]!} />
            ) : (
              <>
                <div className={s.stats}>
                  <span className={s.stat}>
                    <span className={s.statLabel}>Soma</span>
                    <span className={s.statValue}>{sum}</span>
                  </span>
                  <span className={s.stat}>
                    <span className={s.statLabel}>Média</span>
                    <span className={s.statValue}>{(sum / batch.length).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</span>
                  </span>
                  <span className={s.stat}>
                    <span className={s.statLabel}>Menor / maior</span>
                    <span className={s.statValue}>
                      {Math.min(...batch.map((b) => b.total))} / {Math.max(...batch.map((b) => b.total))}
                    </span>
                  </span>
                </div>
                <p className={s.mono} style={{ margin: 0 }}>
                  {batch.map((b) => b.total).join(', ')}
                </p>
              </>
            )}
          </div>
        )}
      </div>

      <div className={s.panel}>
        <h2 className={s.panelTitle}>
          Histórico
          {history.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setHistory([])}>
              Limpar
            </Button>
          )}
        </h2>
        {!history.length && <p className={s.muted}>As rolagens aparecem aqui (guardadas neste navegador).</p>}
        <ol className={s.history}>
          {history.map((h) => (
            <li key={h.id} className={s.historyItem}>
              <button
                type="button"
                title="Rolar novamente"
                onClick={() => {
                  setFormula(h.formula);
                  setLabel(h.label ?? '');
                  roll(h.formula);
                }}
              >
                <span>
                  <code>{h.formula}</code>
                  {h.label && <span className={s.muted}> · {h.label}</span>}
                </span>
                <strong className="tabular">{h.total}</strong>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function RollView({ r }: { r: RollResult }) {
  return (
    <div style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'center' }}>
      <span className={s.total}>{r.total}</span>
      <div className={s.detail}>
        <code>
          {r.formula}
          {r.label ? ` · ${r.label}` : ''}
        </code>
        {r.dice.map((d, i) => (
          <span key={i}>
            {d.text}: [
            {d.rolls.map((v, j) => (
              <span key={j} className={cx(d.kept.length !== d.rolls.length && !keptAt(d, j) && s.dropped, v === d.sides && s.max, v === 1 && s.min)}>
                {v}
                {j < d.rolls.length - 1 ? ', ' : ''}
              </span>
            ))}
            ]
          </span>
        ))}
        {r.modifier !== 0 && <span>Modificadores: {r.modifier > 0 ? `+${r.modifier}` : r.modifier}</span>}
      </div>
    </div>
  );
}

function keptAt(d: { rolls: number[]; kept: number[] }, j: number): boolean {
  const remaining = [...d.kept];
  for (let i = 0; i <= j; i++) {
    const idx = remaining.indexOf(d.rolls[i]!);
    if (i === j) return idx !== -1;
    if (idx !== -1) remaining.splice(idx, 1);
  }
  return false;
}
