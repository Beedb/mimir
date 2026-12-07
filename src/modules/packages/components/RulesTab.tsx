/**
 * Regras gerais do pacote: fórmulas (linguagem controlada), recursos e tabelas.
 * Inclui um testador que executa as fórmulas no motor de regras.
 */
import { useEffect, useMemo, useState } from 'react';
import type { PackageRecord } from '@/core/database/types';
import { notify } from '@/core/notifications/notify';
import { updateManifest } from '@/core/packages/repository';
import type { MimirPackage } from '@/core/packages/schema';
import { slugify, uniqueId } from '@/core/packages/transform';
import { collectVariables, compile, computeDerived, cryptoRoller, evaluate, validateExpression } from '@/core/rules-engine';
import { getSystem } from '@/systems/registry';
import { Badge, Button, Card, EmptyState, Field, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import s from '../packages.module.css';

type Rules = NonNullable<MimirPackage['rules']>;
type Table = NonNullable<Rules['tables']>[number];

export function RulesTab({ rec, editable }: { rec: PackageRecord; editable: boolean }) {
  const rules: Rules = rec.manifest.rules ?? {};
  const save = async (patch: Partial<Rules>) => {
    try {
      await updateManifest(rec.id, { rules: { ...rules, ...patch } });
      notify.success('Regras salvas.');
    } catch (e) {
      notify.error('Não foi possível salvar', (e as Error).message);
    }
  };
  return (
    <div className={uiStyles.stack}>
      <FormulasEditor rec={rec} formulas={rules.formulas ?? {}} editable={editable} onSave={(formulas) => void save({ formulas })} />
      <ResourcesEditor resources={rules.resources ?? []} editable={editable} onSave={(resources) => void save({ resources })} />
      <TablesEditor tables={rules.tables ?? []} editable={editable} onSave={(tables) => void save({ tables })} />
    </div>
  );
}

function FormulasEditor({ rec, formulas, editable, onSave }: { rec: PackageRecord; formulas: Record<string, string>; editable: boolean; onSave: (f: Record<string, string>) => void }) {
  const [rows, setRows] = useState<[string, string][]>(Object.entries(formulas));
  useEffect(() => setRows(Object.entries(formulas)), [formulas]);
  const adapter = getSystem(rec.system);
  const errors = rows.map(([k, v]) => (!k.trim() ? 'Chave obrigatória' : validateExpression(v)));
  const dupes = rows.map(([k], i) => rows.findIndex(([x]) => x === k) !== i);
  const dirty = JSON.stringify(rows) !== JSON.stringify(Object.entries(formulas));
  const valid = errors.every((e) => !e) && !dupes.some(Boolean);

  // Testador
  const variables = useMemo(() => {
    const keys = new Set(rows.map(([k]) => k));
    const vars = new Set<string>();
    rows.forEach(([, v]) => {
      try {
        for (const x of collectVariables(compile(v))) if (!keys.has(x)) vars.add(x);
      } catch {
        /* expressão inválida: já sinalizada */
      }
    });
    return [...vars].sort();
  }, [rows]);
  const [testValues, setTestValues] = useState<Record<string, string>>({});
  const testResult = useMemo(() => {
    if (!valid || !rows.length) return null;
    const ctx: Record<string, unknown> = {};
    for (const v of variables) {
      const raw = testValues[v] ?? '0';
      const segs = v.split('.');
      let cur = ctx;
      segs.slice(0, -1).forEach((sg) => {
        cur[sg] ??= {};
        cur = cur[sg] as Record<string, unknown>;
      });
      cur[segs[segs.length - 1]!] = Number.isNaN(Number(raw)) ? raw : Number(raw);
    }
    return computeDerived({ context: ctx, formulas: Object.fromEntries(rows) });
  }, [rows, variables, testValues, valid]);

  return (
    <Card>
      <h3>Fórmulas</h3>
      <p className={uiStyles.muted}>
        Expressões na linguagem controlada do Mímir (sem JavaScript). Ex.: <code>10 + des</code>, <code>floor(nivel / 2)</code>,{' '}
        <code>if(nivel &gt;= 5, 2, 1)</code>. Fórmulas podem usar umas às outras.
      </p>
      {adapter && adapter.derivedKeys.length > 0 && (
        <p className={uiStyles.row}>
          <span className={uiStyles.muted}>Chaves que a ficha do {adapter.shortName} espera:</span>
          {adapter.derivedKeys.map((d) => (
            <Badge key={d.key} tone={rows.some(([k]) => k === d.key) ? 'valid' : 'default'} title={d.description}>
              {d.key}
            </Badge>
          ))}
        </p>
      )}
      {rows.length === 0 && <p className={uiStyles.muted}>Nenhuma fórmula definida.</p>}
      {rows.map(([k, v], i) => (
        <div key={i} className={s.exprRow}>
          <TextInput mono value={k} disabled={!editable} aria-label="Chave" onChange={(e) => setRows(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} />
          <div>
            <TextInput mono value={v} disabled={!editable} aria-label={`Expressão de ${k}`} onChange={(e) => setRows(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
            {(errors[i] || dupes[i]) && <span className={uiStyles.error}>{dupes[i] ? 'Chave repetida' : errors[i]}</span>}
          </div>
          {editable && (
            <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              Remover
            </Button>
          )}
        </div>
      ))}
      {editable && (
        <div className={uiStyles.row}>
          <Button size="sm" icon="plus" onClick={() => setRows([...rows, ['', '0']])}>
            Adicionar fórmula
          </Button>
          <Button size="sm" variant="primary" disabled={!dirty || !valid} onClick={() => onSave(Object.fromEntries(rows))}>
            Salvar fórmulas
          </Button>
        </div>
      )}
      {testResult && (
        <details style={{ marginTop: 16 }}>
          <summary>Testar fórmulas</summary>
          <div className={s.formGrid} style={{ marginTop: 12 }}>
            {variables.map((v) => (
              <Field key={v} label={v} htmlFor={`tv-${v}`}>
                <TextInput id={`tv-${v}`} mono value={testValues[v] ?? '0'} onChange={(e) => setTestValues({ ...testValues, [v]: e.target.value })} />
              </Field>
            ))}
          </div>
          <table className={uiStyles.table}>
            <tbody>
              {Object.values(testResult.breakdown).map((b) => (
                <tr key={b.key}>
                  <td>
                    <code>{b.key}</code>
                  </td>
                  <td className="tabular">{b.error ? <span className={uiStyles.error}>{b.error}</span> : b.final}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {testResult.errors.filter((e) => !testResult.breakdown[e.key]).map((e) => (
            <p key={e.key} className={uiStyles.error}>
              {e.key}: {e.message}
            </p>
          ))}
        </details>
      )}
    </Card>
  );
}

type Resource = NonNullable<Rules['resources']>[number];

function ResourcesEditor({ resources, editable, onSave }: { resources: Resource[]; editable: boolean; onSave: (r: Resource[]) => void }) {
  const [name, setName] = useState('');
  const [max, setMax] = useState('');
  const err = max ? validateExpression(max) : null;
  return (
    <Card>
      <h3>Recursos</h3>
      <p className={uiStyles.muted}>Recursos consumíveis (ex.: PV, PM) e a expressão do valor máximo.</p>
      {resources.length > 0 && (
        <table className={uiStyles.table}>
          <tbody>
            {resources.map((r) => (
              <tr key={r.id}>
                <td>
                  <code>{r.id}</code>
                </td>
                <td>{r.name}</td>
                <td>
                  <code>{r.max ?? '—'}</code>
                </td>
                <td>
                  {editable && (
                    <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => onSave(resources.filter((x) => x.id !== r.id))}>
                      Remover
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editable && (
        <div className={s.exprRow} style={{ marginTop: 12 }}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (ex.: Pontos de Vida)" aria-label="Nome do recurso" />
          <div>
            <TextInput mono value={max} onChange={(e) => setMax(e.target.value)} placeholder="Máximo (expressão, opcional)" aria-label="Máximo" />
            {err && <span className={uiStyles.error}>{err}</span>}
          </div>
          <Button
            size="sm"
            icon="plus"
            disabled={!name.trim() || !!err}
            onClick={() => {
              onSave([...resources, { id: uniqueId(slugify(name), resources.map((r) => r.id)), name: name.trim(), ...(max ? { max } : {}) }]);
              setName('');
              setMax('');
            }}
          >
            Adicionar
          </Button>
        </div>
      )}
    </Card>
  );
}

function parseRows(text: string): Table['rows'] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(\d+)(?:\s*[-–]\s*(\d+))?\s*[:|]\s*(.*)$/.exec(line);
      if (m) {
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        return { range: [a, b] as [number, number], cells: m[3]!.split('|').map((c) => c.trim()) };
      }
      return { cells: line.split('|').map((c) => c.trim()) };
    });
}

function rowsToText(rows: Table['rows']): string {
  return rows.map((r) => `${r.range ? (r.range[0] === r.range[1] ? `${r.range[0]}: ` : `${r.range[0]}-${r.range[1]}: `) : ''}${r.cells.join(' | ')}`).join('\n');
}

function TablesEditor({ tables, editable, onSave }: { tables: Table[]; editable: boolean; onSave: (t: Table[]) => void }) {
  const [editing, setEditing] = useState<Table | null>(null);
  const [text, setText] = useState('');
  const [rolled, setRolled] = useState<Record<string, string>>({});

  const rollOn = (t: Table) => {
    if (!t.roll) return;
    try {
      const value = Number(evaluate(t.roll, {}, { roller: cryptoRoller }).value);
      const row = t.rows.find((r) => r.range && value >= r.range[0] && value <= r.range[1]);
      setRolled({ ...rolled, [t.id]: `${value} → ${row ? row.cells.join(' · ') : 'nenhuma linha corresponde'}` });
    } catch (e) {
      setRolled({ ...rolled, [t.id]: (e as Error).message });
    }
  };

  const startNew = () => {
    setEditing({ id: '', title: '', columns: ['Resultado'], rows: [] });
    setText('');
  };

  const commit = () => {
    if (!editing) return;
    const rows = parseRows(text);
    const id = editing.id || uniqueId(slugify(editing.title), tables.map((t) => t.id));
    const next: Table = { ...editing, id, rows, ...(editing.roll ? {} : { roll: undefined }) };
    onSave(editing.id ? tables.map((t) => (t.id === editing.id ? next : t)) : [...tables, next]);
    setEditing(null);
  };

  const rollErr = editing?.roll ? validateExpression(editing.roll) : null;

  return (
    <Card>
      <h3>Tabelas</h3>
      <p className={uiStyles.muted}>Tabelas de consulta ou aleatórias (com expressão de rolagem e faixas).</p>
      {tables.length === 0 && !editing && <EmptyState icon="list" title="Nenhuma tabela" />}
      {tables.map((t) => (
        <details key={t.id} style={{ marginBottom: 8 }}>
          <summary>
            <strong>{t.title}</strong> <code className={uiStyles.muted}>{t.id}</code> {t.roll && <Badge icon="dice">{t.roll}</Badge>}
          </summary>
          <table className={uiStyles.table} style={{ marginTop: 8 }}>
            <thead>
              <tr>
                {t.rows.some((r) => r.range) && <th>Faixa</th>}
                {t.columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={i}>
                  {t.rows.some((x) => x.range) && <td className="tabular">{r.range ? (r.range[0] === r.range[1] ? r.range[0] : `${r.range[0]}–${r.range[1]}`) : ''}</td>}
                  {r.cells.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className={uiStyles.row} style={{ marginTop: 8 }}>
            {t.roll && (
              <Button size="sm" icon="dice" onClick={() => rollOn(t)}>
                Rolar na tabela
              </Button>
            )}
            {rolled[t.id] && <span>{rolled[t.id]}</span>}
            {editable && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="edit"
                  onClick={() => {
                    setEditing(structuredClone(t));
                    setText(rowsToText(t.rows));
                  }}
                >
                  Editar
                </Button>
                <Button size="sm" variant="ghost" icon="trash" onClick={() => onSave(tables.filter((x) => x.id !== t.id))}>
                  Remover
                </Button>
              </>
            )}
          </div>
        </details>
      ))}
      {editable && !editing && (
        <Button size="sm" icon="plus" onClick={startNew}>
          Nova tabela
        </Button>
      )}
      {editing && (
        <div className={uiStyles.stack} style={{ marginTop: 12 }}>
          <div className={s.formGrid}>
            <Field label="Título" htmlFor="tb-title">
              <TextInput id="tb-title" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            </Field>
            <Field label="Rolagem (opcional)" htmlFor="tb-roll" error={rollErr}>
              <TextInput id="tb-roll" mono value={editing.roll ?? ''} onChange={(e) => setEditing({ ...editing, roll: e.target.value || undefined })} placeholder="1d20" />
            </Field>
            <Field label="Colunas (separadas por |)" htmlFor="tb-cols">
              <TextInput
                id="tb-cols"
                value={editing.columns.join(' | ')}
                onChange={(e) => setEditing({ ...editing, columns: e.target.value.split('|').map((c) => c.trim()).filter(Boolean) })}
              />
            </Field>
          </div>
          <Field label="Linhas" htmlFor="tb-rows" help='Uma por linha. Faixa opcional no início: "1-5: célula | célula".'>
            <TextArea id="tb-rows" mono rows={8} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className={uiStyles.row}>
            <Button variant="primary" disabled={!editing.title.trim() || !editing.columns.length || !!rollErr} onClick={commit}>
              Salvar tabela
            </Button>
            <Button onClick={() => setEditing(null)}>Cancelar</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
