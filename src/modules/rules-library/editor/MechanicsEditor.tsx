/**
 * Editor das propriedades mecânicas: requisitos, modificadores, fórmulas,
 * ações e progressão. Toda expressão é validada pela linguagem controlada.
 */
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { zAction, zProgressionStep, type Mechanics } from '@/core/packages/schema';
import { validateExpression } from '@/core/rules-engine';
import type { EntryTypeDef } from '@/systems/types';
import { Button, Card, Field, Select, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import s from './editor.module.css';

type Req = NonNullable<Mechanics['requirements']>[number];
type Mod = NonNullable<Mechanics['modifiers']>[number];

function ExprInput({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  const err = value ? validateExpression(value) : null;
  return (
    <div>
      <TextInput mono aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!err} />
      {err && <span className={uiStyles.error}>{err}</span>}
    </div>
  );
}

export function MechanicsEditor({ value, onChange, typeDef }: { value: Mechanics; onChange: (m: Mechanics) => void; typeDef?: EntryTypeDef }) {
  const caps = typeDef?.mechanics ?? { requirements: true, modifiers: true, formulas: true, actions: true, progression: true };
  const set = (patch: Partial<Mechanics>) => onChange(prune({ ...value, ...patch }));
  const reqs = value.requirements ?? [];
  const mods = value.modifiers ?? [];
  const formulas = Object.entries(value.formulas ?? {});

  return (
    <div className={uiStyles.stack}>
      {caps.requirements && (
        <Card>
          <h3>Requisitos</h3>
          <p className={uiStyles.muted}>Expressões booleanas verificadas pelo criador e pela ficha (ex.: <code>nivel &gt;= 5</code>). Falhas geram alertas, não bloqueios.</p>
          {reqs.map((r, i) => (
            <div key={i} className={s.reqRow}>
              <ExprInput label="Condição" value={r.expr} onChange={(v) => set({ requirements: reqs.map((x, j) => (j === i ? { ...x, expr: v } : x)) })} />
              <TextInput aria-label="Mensagem" placeholder="Mensagem explicativa" value={r.message} onChange={(e) => set({ requirements: reqs.map((x, j) => (j === i ? { ...x, message: e.target.value } : x)) })} />
              <Select aria-label="Gravidade" value={r.severity ?? 'invalid'} onChange={(e) => set({ requirements: reqs.map((x, j) => (j === i ? { ...x, severity: e.target.value as Req['severity'] } : x)) })}>
                <option value="invalid">Inválido</option>
                <option value="warning">Atenção</option>
              </Select>
              <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => set({ requirements: reqs.filter((_, j) => j !== i) })}>
                Remover
              </Button>
            </div>
          ))}
          <Button size="sm" icon="plus" onClick={() => set({ requirements: [...reqs, { expr: '', message: '' }] })}>
            Adicionar requisito
          </Button>
        </Card>
      )}

      {caps.modifiers && (
        <Card>
          <h3>Modificadores</h3>
          <p className={uiStyles.muted}>Alteram valores da ficha (ex.: alvo <code>defesa</code>, operação +, valor <code>2</code>).</p>
          {mods.map((m, i) => (
            <div key={i} className={s.listRow}>
              <TextInput mono aria-label="Alvo" placeholder="Alvo (ex.: defesa)" value={m.target} onChange={(e) => set({ modifiers: mods.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)) })} />
              <Select aria-label="Operação" value={m.op} onChange={(e) => set({ modifiers: mods.map((x, j) => (j === i ? { ...x, op: e.target.value as Mod['op'] } : x)) })}>
                <option value="add">somar</option>
                <option value="mul">multiplicar</option>
                <option value="set">definir</option>
                <option value="max">mínimo de</option>
                <option value="min">máximo de</option>
              </Select>
              <ExprInput label="Valor" value={m.value} onChange={(v) => set({ modifiers: mods.map((x, j) => (j === i ? { ...x, value: v } : x)) })} />
              <ExprInput label="Condição (opcional)" value={m.condition ?? ''} onChange={(v) => set({ modifiers: mods.map((x, j) => (j === i ? { ...x, condition: v || undefined } : x)) })} />
              <TextInput aria-label="Origem" placeholder="Origem" value={m.source ?? ''} onChange={(e) => set({ modifiers: mods.map((x, j) => (j === i ? { ...x, source: e.target.value || undefined } : x)) })} />
              <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => set({ modifiers: mods.filter((_, j) => j !== i) })}>
                Remover
              </Button>
            </div>
          ))}
          <Button size="sm" icon="plus" onClick={() => set({ modifiers: [...mods, { target: '', op: 'add', value: '0' }] })}>
            Adicionar modificador
          </Button>
        </Card>
      )}

      {caps.formulas && (
        <Card>
          <h3>Fórmulas</h3>
          {formulas.map(([k, v], i) => (
            <div key={i} className={s.reqRow}>
              <TextInput
                mono
                aria-label="Chave"
                value={k}
                onChange={(e) => set({ formulas: Object.fromEntries(formulas.map(([kk, vv], j) => (j === i ? [e.target.value, vv] : [kk, vv]))) })}
              />
              <ExprInput label="Expressão" value={v} onChange={(nv) => set({ formulas: Object.fromEntries(formulas.map(([kk, vv], j) => (j === i ? [kk, nv] : [kk, vv]))) })} />
              <span />
              <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => set({ formulas: Object.fromEntries(formulas.filter((_, j) => j !== i)) })}>
                Remover
              </Button>
            </div>
          ))}
          <Button size="sm" icon="plus" onClick={() => set({ formulas: { ...value.formulas, [`formula${formulas.length + 1}`]: '0' } })}>
            Adicionar fórmula
          </Button>
        </Card>
      )}

      {caps.actions && (
        <JsonBlock
          title="Ações"
          help='Lista de ações automatizáveis: custos, rolagens e efeitos. Ex.: [{"id":"ataque","name":"Ataque","rolls":[{"id":"dano","expr":"1d8"}],"effects":[{"kind":"damage","resource":"pv","amount":"rolagem.dano"}]}]'
          schema={z.array(zAction)}
          value={value.actions}
          onChange={(actions) => set({ actions: actions as Mechanics['actions'] })}
        />
      )}
      {caps.progression && (
        <JsonBlock
          title="Progressão"
          help='Passos por nível. Ex.: [{"level":1,"grants":["habilidade-x"],"values":{"bonus":"1"}}]'
          schema={z.array(zProgressionStep)}
          value={value.progression}
          onChange={(progression) => set({ progression: progression as Mechanics['progression'] })}
        />
      )}
    </div>
  );
}

function JsonBlock({ title, help, schema, value, onChange }: { title: string; help: string; schema: z.ZodType; value: unknown; onChange: (v: unknown) => void }) {
  const [text, setText] = useState(value ? JSON.stringify(value, null, 2) : '');
  const [error, setError] = useState<string | null>(null);
  const emitted = useRef<unknown>(value);
  useEffect(() => {
    // Sincroniza apenas mudanças externas, sem reformatar enquanto o usuário digita.
    if (value !== emitted.current) {
      emitted.current = value;
      setText(value ? JSON.stringify(value, null, 2) : '');
    }
  }, [value]);
  const apply = (t: string) => {
    setText(t);
    if (!t.trim()) {
      setError(null);
      emitted.current = undefined;
      onChange(undefined);
      return;
    }
    try {
      const parsed = schema.safeParse(JSON.parse(t));
      if (!parsed.success) {
        setError(parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join(' · '));
        return;
      }
      setError(null);
      const next = (parsed.data as unknown[]).length ? parsed.data : undefined;
      emitted.current = next;
      onChange(next);
    } catch (e) {
      setError(`JSON inválido: ${(e as Error).message}`);
    }
  };
  return (
    <Card>
      <h3>{title}</h3>
      <Field label="Definição (JSON validado)" help={help} error={error}>
        <TextArea mono rows={6} value={text} onChange={(e) => apply(e.target.value)} />
      </Field>
    </Card>
  );
}

/** Remove listas e objetos vazios para manter o pacote limpo. */
function prune(m: Mechanics): Mechanics {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m)) {
    if (v === undefined) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    out[k] = v;
  }
  return out as Mechanics;
}
