/**
 * Rola uma tabela dos pacotes: escolha de subtabela (coluna de dado) e grupo
 * (ex.: ND), resultado com dados internos rolados e tabelas citadas.
 */
import { useState } from 'react';
import { rollTable, tableResultMarkdown, type RollableTable, type TableRollResult } from '@/core/gm/tables';
import { createId } from '@/shared/utilities/ids';
import { Button, Checkbox, Field, Select } from '@/shared/components/uiAll';
import { ResultCard, type TempResult } from './ResultCard';
import s from '../gm.module.css';

export function TableRoller({ rt, all, onOpenTable, kind = 'tabela' }: { rt: RollableTable; all: RollableTable[]; onOpenTable?: (id: string) => void; kind?: string }) {
  const [sub, setSub] = useState(rt.subtables[0]!.id);
  const [group, setGroup] = useState(rt.groups[0] ?? '');
  const [inner, setInner] = useState(true);
  const [results, setResults] = useState<(TempResult & { raw: TableRollResult })[]>([]);
  const st = rt.subtables.find((x) => x.id === sub) ?? rt.subtables[0]!;
  const groups = [...st.rows.keys()];

  const roll = () => {
    const r = rollTable(rt, st.id, group, undefined, inner);
    setResults((prev) => [{ id: createId(), kind, title: `${r.tableTitle}${r.group ? ` — ${rt.groupHeader ?? ''} ${r.group}` : ''}`, text: tableResultMarkdown(r), source: `${r.dice} = ${r.roll}`, raw: r }, ...prev].slice(0, 20));
  };

  return (
    <div className={s.panel}>
      <div className={s.formGrid}>
        {rt.subtables.length > 1 && (
          <Field label="Coluna" htmlFor={`tr-sub-${rt.table.id}`}>
            <Select id={`tr-sub-${rt.table.id}`} value={st.id} onChange={(e) => setSub(e.target.value)}>
              {rt.subtables.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {groups.length > 1 && (
          <Field label={rt.groupHeader || 'Grupo'} htmlFor={`tr-g-${rt.table.id}`}>
            <Select id={`tr-g-${rt.table.id}`} value={groups.includes(group) ? group : groups[0]} onChange={(e) => setGroup(e.target.value)}>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Checkbox label="Rolar dados do resultado" checked={inner} onChange={(e) => setInner(e.target.checked)} />
        <Button variant="primary" icon="dice" onClick={roll}>
          Rolar {st.dice.sides === 100 && st.dice.count === 1 ? 'd%' : `${st.dice.count}d${st.dice.sides}`}
        </Button>
      </div>
      {results.map((r) => (
        <ResultCard
          key={r.id}
          result={r}
          onDiscard={() => setResults((p) => p.filter((x) => x.id !== r.id))}
          extra={r.raw.references
            .map((ref) => all.find((t) => t.table.id.startsWith(ref)))
            .filter((t): t is RollableTable => !!t)
            .map((t) => (
              <Button key={t.table.id} size="sm" variant="ghost" icon="link" onClick={() => onOpenTable?.(t.table.id)}>
                {t.table.title.split(':')[0]}
              </Button>
            ))}
        />
      ))}
    </div>
  );
}
