/**
 * Diálogos da ficha: histórico com desfazer, ajustes (modificadores e valores
 * manuais) e subir de nível (inclui multiclasse).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import type { CharacterRecord, ModifierOp } from '@/core/characters/types';
import { contentsOfType, findContent } from '@/core/characters/systemRules';
import { listHistory, undo, UndoBlockedError } from '@/core/history/history';
import { notify } from '@/core/notifications/notify';
import { validateExpression } from '@/core/rules-engine';
import { Badge, Button, Dialog, Field, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { createId, formatDateTime } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import type { BlockProps } from './SheetBlocks';
import s from '../characters.module.css';

export function HistoryDialog({ open, onClose, character }: { open: boolean; onClose: () => void; character: CharacterRecord }) {
  const items = useLiveQuery(() => (open ? listHistory({ entityType: 'characters', entityId: character.id, limit: 200 }) : []), [open, character.id, character.rev]);
  const [onlyChanges, setOnlyChanges] = useState(false);
  const list = (items ?? []).filter((h) => !onlyChanges || h.undoable);
  return (
    <Dialog title={`Histórico — ${character.name || 'Sem nome'}`} open={open} onClose={onClose} wide>
      <div className={uiStyles.row}>
        <Button size="sm" variant={onlyChanges ? 'primary' : 'default'} onClick={() => setOnlyChanges(!onlyChanges)} aria-pressed={onlyChanges}>
          Ocultar rolagens
        </Button>
        <span className={uiStyles.muted}>Desfazer restaura o estado anterior; se uma alteração posterior depender dela, desfaça a posterior antes.</span>
      </div>
      <ol className={s.historyList}>
        {list.map((h) => (
          <li key={h.id} className={cx(s.historyItem, h.undone && s.dim)}>
            <span className={s.historyDate}>{formatDateTime(h.at)}</span>
            <span>
              {h.action === 'rolagem' && <Badge>rolagem</Badge>} {h.summary}
              {h.undone && <Badge tone="warning">desfeito</Badge>}
            </span>
            {h.undoable && !h.undone && (
              <Button
                size="sm"
                variant="ghost"
                icon="rotate"
                onClick={async () => {
                  try {
                    await undo(h.id);
                    notify.success('Alteração desfeita.');
                  } catch (e) {
                    notify.warning(e instanceof UndoBlockedError ? e.message : 'Não foi possível desfazer.', e instanceof UndoBlockedError ? undefined : (e as Error).message);
                  }
                }}
              >
                Desfazer
              </Button>
            )}
          </li>
        ))}
      </ol>
      {items && !list.length && <p className={uiStyles.muted}>Sem registros.</p>}
    </Dialog>
  );
}

const OPS: { id: ModifierOp; label: string }[] = [
  { id: 'add', label: 'Somar' },
  { id: 'mul', label: 'Multiplicar' },
  { id: 'set', label: 'Definir' },
  { id: 'max', label: 'No mínimo' },
  { id: 'min', label: 'No máximo' },
];

export function AdjustmentsDialog({ open, onClose, c, sheet, adapter, update }: BlockProps & { open: boolean; onClose: () => void }) {
  const [target, setTarget] = useState('defesa');
  const [op, setOp] = useState<ModifierOp>('add');
  const [value, setValue] = useState('1');
  const [source, setSource] = useState('');
  const [ovKey, setOvKey] = useState('defesa');
  const [ovValue, setOvValue] = useState('');
  const error = value.trim() ? validateExpression(value) : 'Informe um valor.';

  const targets = [
    ...adapter.derivedKeys.filter((k) => k.key in sheet.derived.values).map((k) => ({ id: k.key, label: k.label })),
    { id: 'ataque', label: 'Ataques (todos)' },
    { id: 'dano', label: 'Dano (todos)' },
    // Alvos por arma, CD e resistências (sistemas cuja ficha os calcula).
    ...(sheet.dcs
      ? [
          { id: 'dano.passo', label: 'Passos de dano (todas as armas)' },
          { id: 'dano.dados', label: 'Dados de dano a mais (todas as armas)' },
          { id: 'cdVeneno', label: 'CD dos venenos' },
          { id: 'critico.margem', label: 'Margem de ameaça (todas as armas)' },
          { id: 'critico.multiplicador', label: 'Multiplicador de crítico (todas as armas)' },
          { id: 'cdMagia', label: 'CD das magias' },
          { id: 'custoMagia', label: 'Custo das magias (PM; reduções não somam)' },
          { id: 'custoMagia.metade', label: 'Custo das magias à metade (1 = sim)' },
          { id: 'manobra', label: 'Teste de manobra' },
          { id: 'deslocamentos.voo', label: 'Deslocamento de voo (m; vale o maior)' },
          { id: 'deslocamentos.natacao', label: 'Deslocamento de natação (m; vale o maior)' },
          { id: 'deslocamentos.escalada', label: 'Deslocamento de escalada (m; vale o maior)' },
          ...[...new Map([...(sheet.resistances ?? []).map((r) => [r.key, r.label] as const), ['medo', 'Medo'], ['mental', 'Efeitos mentais'], ['veneno', 'Veneno'], ['magia', 'Magia'], ['rd', 'Redução de dano']]).entries()].map(([k, l]) => ({
            id: `resistencias.${k}`,
            label: `Resistência: ${l}`,
          })),
        ]
      : []),
    ...sheet.skills.map((sk) => ({ id: `pericias.${sk.id}`, label: `Perícia: ${sk.name}` })),
  ];
  const labelOf = (id: string) => targets.find((t) => t.id === id)?.label ?? id;
  const overridable = targets.filter((t) => t.id === 'defesa' || t.id in sheet.derived.values || t.id.startsWith('pericias.'));

  return (
    <Dialog title="Ajustes da ficha" open={open} onClose={onClose} wide>
      <h3 className={s.subTitle}>Modificadores personalizados</h3>
      <p className={uiStyles.muted}>Somam-se aos cálculos das regras (itens mágicos, efeitos, decisões do mestre). O valor aceita expressões, como “atributos.car” ou “2”.</p>
      <ul className={s.featureList}>
        {c.modifiers.map((m) => (
          <li key={m.id}>
            <strong>{labelOf(m.target)}</strong> — {OPS.find((o) => o.id === m.op)?.label} {m.value} <span className={uiStyles.muted}>({m.source})</span>{' '}
            <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => update({ modifiers: c.modifiers.filter((x) => x.id !== m.id) }, `Modificador removido (${m.source})`)}>
              Remover modificador
            </Button>
          </li>
        ))}
        {!c.modifiers.length && <li className={uiStyles.muted}>Nenhum.</li>}
      </ul>
      <form
        className={s.formGrid}
        onSubmit={(e) => {
          e.preventDefault();
          if (error) return;
          const src = source.trim() || 'Personalizado';
          void update({ modifiers: [...c.modifiers, { id: createId(), target, op, value: value.trim(), source: src }] }, `Modificador em ${labelOf(target)}: ${op} ${value.trim()} (${src})`);
          setSource('');
        }}
      >
        <Field label="Alvo" htmlFor="m-target">
          <Select id="m-target" value={target} onChange={(e) => setTarget(e.target.value)}>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Operação" htmlFor="m-op">
          <Select id="m-op" value={op} onChange={(e) => setOp(e.target.value as ModifierOp)}>
            {OPS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Valor" htmlFor="m-value" error={value.trim() ? error : undefined}>
          <TextInput id="m-value" mono value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label="Origem" htmlFor="m-source">
          <TextInput id="m-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ex.: Anel de proteção" />
        </Field>
        <div>
          <Button type="submit" icon="plus" disabled={!!error}>
            Adicionar modificador
          </Button>
        </div>
      </form>

      <h3 className={s.subTitle}>Valores manuais</h3>
      <p className={uiStyles.muted}>Substituem o resultado calculado (aparecem destacados na ficha). Use quando a mesa decidir algo fora das regras.</p>
      <ul className={s.featureList}>
        {Object.entries(c.overrides).map(([k, v]) => (
          <li key={k}>
            <strong>{labelOf(k)}</strong> = {v}{' '}
            <span className={uiStyles.muted}>(calculado: {sheet.derived.breakdown[k]?.computed ?? '—'})</span>{' '}
            <Button
              size="sm"
              variant="ghost"
              icon="x"
              iconOnly
              onClick={() => {
                const next = { ...c.overrides };
                delete next[k];
                void update({ overrides: next }, `Valor manual removido: ${labelOf(k)}`);
              }}
            >
              Remover valor manual
            </Button>
          </li>
        ))}
        {!Object.keys(c.overrides).length && <li className={uiStyles.muted}>Nenhum.</li>}
      </ul>
      <form
        className={uiStyles.row}
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(ovValue);
          if (ovValue.trim() === '' || !Number.isFinite(n)) return;
          void update({ overrides: { ...c.overrides, [ovKey]: n } }, `Valor manual: ${labelOf(ovKey)} = ${n}`);
          setOvValue('');
        }}
      >
        <Select aria-label="Valor a substituir" value={ovKey} onChange={(e) => setOvKey(e.target.value)}>
          {overridable.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </Select>
        <TextInput type="number" aria-label="Valor manual" className={s.numInput} value={ovValue} onChange={(e) => setOvValue(e.target.value)} />
        <Button type="submit" icon="check">
          Definir
        </Button>
      </form>
    </Dialog>
  );
}

export function LevelUpDialog({ open, onClose, c, rules, sheet, adapter, update }: BlockProps & { open: boolean; onClose: () => void }) {
  const classes = contentsOfType(rules, 'classe');
  const [choice, setChoice] = useState('');
  const current = choice || c.classes[0]?.uid || classes[0]?.uid || '';
  const entry = findContent(rules, current);
  const existing = c.classes.find((x) => x.uid === current);
  const nextLevel = c.level + 1;
  const xpShort = c.progression === 'xp' && sheet.levelByXp !== null && sheet.levelByXp < nextLevel;
  const newStep = entry?.data.mechanics?.progression?.find((p) => p.level === (existing?.levels ?? 0) + 1);
  const [picks, setPicks] = useState<Record<string, string>>({});
  /** Escolha extra do poder escolhido: atributo (Aumento de Atributo) ou perícia (ex.: "Diplomacia ou Nobreza"). */
  const [extra, setExtra] = useState<Record<string, string>>({});
  const pickedFields = (key: string) => rules.contents.find((x) => x.uid === picks[key])?.data.mechanics?.fields ?? {};
  const optionsFor = (from: { category?: string; type?: string; entries?: string[] }) =>
    rules.contents.filter(
      (rc) =>
        (!from.type || rc.type === from.type) &&
        (!from.category || rc.data.category === from.category) &&
        (!from.entries?.length || from.entries.includes(rc.entryId) || from.entries.includes(rc.uid)) &&
        !c.abilities.some((a) => a.uid === rc.uid),
    );

  const apply = async (cls: CharacterRecord['classes'][number] | undefined) => {
    if (!entry && !cls) return;
    const classesNext = existing
      ? c.classes.map((x) => (x.uid === current ? { ...x, levels: x.levels + 1 } : x))
      : [...c.classes, { uid: entry!.uid, name: entry!.title, levels: 1 }];
    const name = existing?.name ?? entry?.title ?? '';
    // Recursos já registrados ganham o aumento do máximo (ex.: PV do novo nível).
    const after = adapter.character?.computeSheet({ ...c, classes: classesNext, level: nextLevel }, rules);
    const resources = { ...c.resources };
    for (const r of after?.resources ?? []) {
      const before = sheet.resources.find((x) => x.id === r.id);
      const stored = resources[r.id];
      if (stored && before && r.max > before.max) resources[r.id] = { ...stored, current: stored.current + (r.max - before.max) };
    }
    // Escolhas do nível (ex.: "Poder de guerreiro"): um assunto do pacote ou um nome livre.
    const abilities = [...c.abilities];
    const attributeBonuses = { ...c.attributeBonuses };
    const modifiers = [...c.modifiers];
    for (const ch of newStep?.choices ?? []) {
      for (let i = 0; i < ch.count; i++) {
        const key = `${ch.id}:${i}`;
        const v = picks[key]?.trim();
        if (!v) continue;
        const rc = rules.contents.find((x) => x.uid === v);
        const f = rc?.data.mechanics?.fields ?? {};
        const x = extra[key];
        let name = rc?.title ?? v;
        if (x && Number(f.aumentoAtributo)) {
          attributeBonuses[x] = (attributeBonuses[x] ?? 0) + Number(f.aumentoAtributo);
          name = `${name} (${adapter.attributes.find((a) => a.id === x)?.abbr ?? x})`;
        }
        // Escolha genérica gravada como modificador (ex.: escola de Especialista em Escola → cdMagia.<escola>).
        if (x && Array.isArray(f.escolhaOpcoes) && typeof f.escolhaAlvo === 'string') {
          modifiers.push({ id: createId(), target: f.escolhaAlvo.replace('{}', x), op: 'add', value: String(f.escolhaValor ?? '0'), source: rc!.title });
          const opt = (f.escolhaOpcoes as string[]).find((o) => o.split('|')[0] === x);
          name = `${name} (${opt?.split('|')[1] ?? x})`;
        }
        if (x && Array.isArray(f.escolhaPericias)) {
          modifiers.push({ id: createId(), target: `pericias.${x}`, op: 'add', value: String(Number(f.bonusEscolhaPericia) || 0), source: rc!.title });
          name = `${name} (${rules.contents.find((s2) => s2.type === 'pericia' && s2.entryId === x)?.title ?? x})`;
        }
        abilities.push({ id: createId(), uid: rc?.uid, name, source: ch.label, level: nextLevel });
      }
    }
    await update({ classes: classesNext, level: nextLevel, resources, abilities, attributeBonuses, modifiers }, `Subiu para o nível ${nextLevel} (${name} ${(existing?.levels ?? 0) + 1})`);
    notify.success(`Nível ${nextLevel}!`, 'PV, PM e perícias foram recalculados. Ajuste PV/PM atuais e escolha novos poderes se for o caso.');
    onClose();
  };

  return (
    <Dialog
      title={`Subir para o nível ${nextLevel}`}
      open={open}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="star" disabled={!entry} onClick={() => apply(existing)}>
            Subir de nível
          </Button>
        </>
      }
    >
      <Field label="Classe" htmlFor="lv-class" help="Escolher uma classe nova é multiclasse.">
        <Select id="lv-class" value={current} onChange={(e) => setChoice(e.target.value)}>
          {c.classes.length > 0 && (
            <optgroup label="Classes atuais">
              {c.classes.map((x) => (
                <option key={x.uid} value={x.uid}>
                  {x.name} (nível {x.levels} → {x.levels + 1})
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Outras classes">
            {classes
              .filter((x) => !c.classes.some((y) => y.uid === x.uid))
              .map((x) => (
                <option key={x.uid} value={x.uid}>
                  {x.title}
                </option>
              ))}
          </optgroup>
        </Select>
      </Field>
      {xpShort && (
        <p className={s.warnText}>
          Pela experiência ({c.xp} XP) o personagem está no nível {sheet.levelByXp}. Subir agora é permitido, mas fica fora da progressão.
        </p>
      )}
      {newStep?.note && (
        <p>
          <strong>Neste nível:</strong> {newStep.note}
        </p>
      )}
      {newStep?.choices?.map((ch) =>
        Array.from({ length: ch.count }, (_, i) => {
          const key = `${ch.id}:${i}`;
          const opts = optionsFor(ch.from);
          const v = picks[key] ?? '';
          const isUid = opts.some((o) => o.uid === v);
          return (
            <Field key={key} label={ch.count > 1 ? `${ch.label} (${i + 1})` : ch.label} htmlFor={`lv-${key}`} help="Escolha da lista ou escreva o nome (poderes descritos só no texto da classe).">
              <Select id={`lv-${key}`} value={isUid ? v : v ? '__livre' : ''} onChange={(e) => setPicks({ ...picks, [key]: e.target.value === '__livre' ? ' ' : e.target.value })}>
                <option value="">— não escolher agora —</option>
                <optgroup label={ch.label}>
                  {opts.map((o) => (
                    <option key={o.uid} value={o.uid}>
                      {o.title}
                      {o.data.mechanics?.fields?.preRequisitos ? ` (pré-req.: ${String(o.data.mechanics.fields.preRequisitos)})` : ''}
                    </option>
                  ))}
                </optgroup>
                {ch.from.entries?.length ? (
                  <optgroup label="Outros poderes">
                    {optionsFor({ type: ch.from.type })
                      .filter((o) => !opts.includes(o))
                      .map((o) => (
                        <option key={o.uid} value={o.uid}>
                          {o.title}
                        </option>
                      ))}
                  </optgroup>
                ) : null}
                <option value="__livre">Outro (escrever o nome)…</option>
              </Select>
              {v && !isUid && <TextInput aria-label={`Nome: ${ch.label}`} value={v.trim()} onChange={(e) => setPicks({ ...picks, [key]: e.target.value || ' ' })} />}
              {isUid && Number(pickedFields(key).aumentoAtributo) > 0 && (
                <Select aria-label="Atributo aumentado" value={extra[key] ?? ''} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })}>
                  <option value="">— atributo (+{Number(pickedFields(key).aumentoAtributo)}) —</option>
                  {adapter.attributes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </Select>
              )}
              {isUid && Array.isArray(pickedFields(key).escolhaOpcoes) && (
                <Select aria-label={String(pickedFields(key).escolhaRotulo ?? 'Escolha')} value={extra[key] ?? ''} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })}>
                  <option value="">— {String(pickedFields(key).escolhaRotulo ?? 'escolha').toLowerCase()} —</option>
                  {(pickedFields(key).escolhaOpcoes as string[]).map((o) => (
                    <option key={o} value={o.split('|')[0]}>
                      {o.split('|')[1] ?? o}
                    </option>
                  ))}
                </Select>
              )}
              {isUid && Array.isArray(pickedFields(key).escolhaPericias) && (
                <Select aria-label="Perícia bonificada" value={extra[key] ?? ''} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })}>
                  <option value="">— perícia —</option>
                  {(pickedFields(key).escolhaPericias as string[]).map((id) => (
                    <option key={id} value={id}>
                      {rules.contents.find((s2) => s2.type === 'pericia' && s2.entryId === id)?.title ?? id}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          );
        }),
      )}
      {adapter.character?.levelUpHint && <p className={uiStyles.muted}>{adapter.character.levelUpHint}</p>}
      {!classes.length && <p className={uiStyles.muted}>Nenhuma classe nos pacotes ativos.</p>}
    </Dialog>
  );
}
