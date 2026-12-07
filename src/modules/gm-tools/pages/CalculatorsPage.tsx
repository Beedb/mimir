/**
 * Calculadoras: distribuição de uma fórmula de dados e chance contra uma
 * dificuldade. Matemática pura sobre o motor de regras — nenhuma regra de sistema embutida.
 */
import { useMemo, useState } from 'react';
import { chance, distribution, type Distribution } from '@/core/gm/calculators';
import { Button, Field, Select, TextInput } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import s from '../gm.module.css';

const pct = (p: number) => `${(p * 100).toLocaleString('pt-BR', { maximumFractionDigits: p < 0.01 ? 3 : 1 })}%`;

export function CalculatorsPage() {
  const [formula, setFormula] = useState('1d20+5');
  const [target, setTarget] = useState(15);
  const [mode, setMode] = useState<'atLeast' | 'atMost'>('atLeast');
  const [dist, setDist] = useState<Distribution | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [compare, setCompare] = useState('');
  const [dist2, setDist2] = useState<Distribution | null>(null);

  const calc = () => {
    try {
      setDist(distribution(formula));
      setDist2(compare.trim() ? distribution(compare) : null);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setDist(null);
    }
  };
  const p = dist ? chance(dist, target, mode) : 0;
  const p2 = dist2 ? chance(dist2, target, mode) : 0;
  const maxProb = useMemo(() => (dist ? Math.max(...dist.probs.values()) : 1), [dist]);

  return (
    <div className={s.twoCol}>
      <div className={s.panel}>
        <h2 className={s.panelTitle}>Chance e distribuição</h2>
        <form
          className={s.formGrid}
          onSubmit={(e) => {
            e.preventDefault();
            calc();
          }}
        >
          <Field label="Fórmula" htmlFor="calc-f" help="Ex.: 1d20+5, 2d20kh1+5, 3d6, 8d6.">
            <TextInput id="calc-f" mono value={formula} onChange={(e) => setFormula(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Comparar com (opcional)" htmlFor="calc-f2" help="Outra fórmula, ex.: 2d20kl1+5.">
            <TextInput id="calc-f2" mono value={compare} onChange={(e) => setCompare(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Alvo" htmlFor="calc-t">
            <TextInput id="calc-t" type="number" value={target} onChange={(e) => setTarget(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Sucesso quando o resultado é" htmlFor="calc-m">
            <Select id="calc-m" value={mode} onChange={(e) => setMode(e.target.value as 'atLeast' | 'atMost')}>
              <option value="atLeast">maior ou igual ao alvo</option>
              <option value="atMost">menor ou igual ao alvo</option>
            </Select>
          </Field>
          <Button type="submit" variant="primary" icon="hash">
            Calcular
          </Button>
        </form>
        {error && (
          <p role="alert" style={{ color: 'var(--invalid, var(--accent))', margin: 0 }}>
            {error}
          </p>
        )}
        {dist && (
          <>
            <div className={s.stats} aria-live="polite">
              <span className={s.stat}>
                <span className={s.statLabel}>Chance</span>
                <span className={s.statValue}>{pct(p)}</span>
              </span>
              {dist2 && (
                <span className={s.stat}>
                  <span className={s.statLabel}>Chance ({dist2.formula})</span>
                  <span className={s.statValue}>{pct(p2)}</span>
                </span>
              )}
              <span className={s.stat}>
                <span className={s.statLabel}>Média</span>
                <span className={s.statValue}>{dist.mean.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</span>
              </span>
              <span className={s.stat}>
                <span className={s.statLabel}>Mínimo / máximo</span>
                <span className={s.statValue}>
                  {dist.min} / {dist.max}
                </span>
              </span>
            </div>
            <p className={s.muted} style={{ margin: 0 }}>
              {dist.exact ? 'Resultado exato (todas as combinações).' : `Estimativa por amostragem (${dist.samples.toLocaleString('pt-BR')} rolagens).`}
            </p>
          </>
        )}
      </div>

      <div className={s.panel}>
        <h2 className={s.panelTitle}>Distribuição</h2>
        {!dist && <p className={s.muted}>Calcule uma fórmula para ver a probabilidade de cada resultado.</p>}
        {dist && (
          <div className={s.bars} role="table" aria-label={`Distribuição de ${dist.formula}`}>
            {[...dist.probs.entries()].map(([v, pr]) => {
              const hit = mode === 'atLeast' ? v >= target : v <= target;
              return (
                <div key={v} className={s.bar} role="row">
                  <span role="cell">{v}</span>
                  <span role="cell">
                    <span className={cx(s.barFill, hit && s.barHit)} style={{ display: 'block', width: `${(pr / maxProb) * 100}%` }} />
                  </span>
                  <span role="cell">{pct(pr)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
