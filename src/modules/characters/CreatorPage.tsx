/**
 * Criador de personagem passo a passo. Cada etapa usa os assuntos e tabelas do
 * pacote do sistema; nada fica bloqueado — problemas aparecem como avisos.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { getDb } from '@/core/database/db';
import { useNavigate } from 'react-router-dom';
import { newCharacter, saveCharacter } from '@/core/characters/repository';
import { contentsOfType, findContent } from '@/core/characters/systemRules';
import type { CharacterRecord, InventoryItem } from '@/core/characters/types';
import { notify } from '@/core/notifications/notify';
import { rollFormula } from '@/core/rules-engine';
import { listSystems, resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, Card, Checkbox, EmptyState, Field, Markdown, PageHeader, Select, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { createId } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import { ContentList, ContentPickerDialog } from './components/ContentPicker';
import { abilityFromContent, customItem, findByTitle, itemFromContent, refOf } from './helpers';
import { signed, useComputedSheet, useSystemRules } from './useCharacterData';
import { IssueList } from './components/IssueList';
import { DhCreatorPage } from './DhCreatorPage';
import s from './characters.module.css';

const STEPS = [
  { id: 'conceito', label: 'Conceito' },
  { id: 'raca', label: 'Raça' },
  { id: 'classe', label: 'Classe' },
  { id: 'atributos', label: 'Atributos' },
  { id: 'origem', label: 'Origem' },
  { id: 'pericias', label: 'Perícias' },
  { id: 'divindade', label: 'Divindade' },
  { id: 'equipamento', label: 'Equipamento' },
  { id: 'revisao', label: 'Revisão' },
] as const;

type Draft = ReturnType<typeof newCharacter>;

export function CreatorPage() {
  const systems = listSystems().filter((x) => x.status === 'ativo' && x.character);
  const [draft, setDraft] = useState<Draft>(() => newCharacter(systems[0]?.id ?? 'tormenta20'));
  const [step, setStep] = useState(0);
  const [raceVariant, setRaceVariant] = useState(0);
  const [freeChoices, setFreeChoices] = useState<string[]>([]);
  const [originItems, setOriginItems] = useState<string[]>([]);
  const [deityPower, setDeityPower] = useState('');
  const [raceSkills, setRaceSkills] = useState<string[]>([]);
  /** Benefícios de origem escolhidos: "pericia:<nome>" ou "poder:<nome>". */
  const [originPicks, setOriginPicks] = useState<string[]>([]);
  /** Poder escolhido para benefícios do tipo "um poder de combate a sua escolha" (uid). */
  const [originFreePower, setOriginFreePower] = useState<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  // Começa pelo primeiro sistema que tem pacote ativo (enquanto nada foi preenchido).
  const activeSystems = useLiveQuery(async () => (await getDb().packages.toArray()).filter((p) => p.enabled).map((p) => p.system));
  const [autoPicked, setAutoPicked] = useState(false);
  useEffect(() => {
    if (autoPicked || !activeSystems) return;
    setAutoPicked(true);
    if (draft.name || activeSystems.includes(draft.system)) return;
    const first = systems.find((x) => activeSystems.includes(x.id));
    if (first) setDraft(newCharacter(first.id));
  }, [activeSystems, autoPicked, draft.name, draft.system, systems]);

  const adapter = resolveSystem(draft.system);
  const support = adapter.character;
  const rules = useSystemRules(draft.system);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const raceEntry = findContent(rules ?? ({ contents: [] } as never), draft.race?.uid)?.data;
  const raceInfo = useMemo(() => support?.raceBonuses(raceEntry) ?? { fixed: {} }, [support, raceEntry]);

  /** Bônus de atributo derivados da raça (fixos/variante + escolhas livres). */
  const applyRaceBonuses = (variant = raceVariant, free = freeChoices) => {
    const fixed = raceInfo.variants?.[variant]?.fixed ?? raceInfo.fixed;
    const bonuses: Record<string, number> = { ...fixed };
    if (raceInfo.free) for (const id of free) bonuses[id] = (bonuses[id] ?? 0) + raceInfo.free.amount;
    set({ attributeBonuses: bonuses });
  };

  const preview = useComputedSheet(draft as CharacterRecord, rules);

  const systemPicker = (
    <Field label="Sistema" htmlFor="c-sys">
      <Select id="c-sys" value={draft.system} onChange={(e) => setDraft(newCharacter(e.target.value, { name: draft.name, player: draft.player, concept: draft.concept }))}>
        {systems.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </Select>
    </Field>
  );
  if (support?.creator === 'daggerheart' && rules) {
    return <DhCreatorPage key={draft.system} draft={draft} setDraft={setDraft} rules={rules} adapter={adapter} systemPicker={systemPicker} />;
  }

  if (!systems.length) {
    return (
      <EmptyState icon="person" title="Nenhum sistema com fichas">
        <p>Os sistemas instalados ainda não têm suporte a fichas.</p>
      </EmptyState>
    );
  }
  if (!rules || !support) return null;

  const noPackages = rules.packageIds.length === 0;
  const races = contentsOfType(rules, 'raca');
  const classes = contentsOfType(rules, 'classe');
  const origins = contentsOfType(rules, 'origem');
  const deities = contentsOfType(rules, 'divindade');
  const classEntry = findContent(rules, draft.classes[0]?.uid)?.data;
  const classInfo = support.classSkills(classEntry, rules);
  const originEntry = findContent(rules, draft.origin?.uid)?.data;
  const originInfo = support.originInfo(originEntry);
  const raceSkillChoice = support.raceSkillChoice?.(raceEntry) ?? null;
  const originBenefitCount = Number(rules.formulas.beneficiosOrigem) || 2;
  /** Resolve o nome de um poder de benefício: poder do pacote ou, se não houver, o poder próprio da origem. */
  const originPowerContent = (name: string) =>
    findByTitle(rules.contents, 'poder', name) ?? (originInfo.ownPower ? rules.contents.find((x) => x.entryId === originInfo.ownPower) : undefined);
  const freePowerCategory = (name: string) => name.match(/um poder (?:d[aeo]s?\s+)?([\p{L}]+) a sua escolha/iu)?.[1];
  const deityEntry = findContent(rules, draft.deity?.uid)?.data;
  const pb = support.pointBuy(rules);
  const level = Math.max(1, draft.level);
  const moneyFormula = support.startingMoney(rules, level);

  const finish = async () => {
    if (!draft.name.trim()) {
      notify.warning('Dê um nome ao personagem antes de criar.');
      setStep(0);
      return;
    }
    setSaving(true);
    try {
      const abilities = [...draft.abilities];
      for (const name of support.raceAbilities(raceEntry)) abilities.push({ id: createId(), name, source: `Raça (${draft.race?.name})` });
      if (deityPower) {
        const rc = findByTitle(rules.contents, 'poder', deityPower);
        abilities.push(rc ? abilityFromContent(rc, `Poder concedido (${draft.deity?.name})`) : { id: createId(), name: deityPower, source: `Poder concedido (${draft.deity?.name})` });
      }
      const modifiers = [...draft.modifiers];
      if (raceSkillChoice) for (const id of raceSkills) modifiers.push({ id: createId(), target: `pericias.${id}`, op: 'add', value: String(raceSkillChoice.amount), source: raceSkillChoice.source });
      for (const pick of originPicks.filter((x) => x.startsWith('poder:'))) {
        const name = pick.slice(6);
        const chosen = originFreePower[name] ? rules.contents.find((x) => x.uid === originFreePower[name]) : freePowerCategory(name) ? undefined : originPowerContent(name);
        if (chosen) abilities.push(abilityFromContent(chosen, `Origem (${draft.origin?.name})`));
        else if (!freePowerCategory(name)) abilities.push({ id: createId(), name, source: `Origem (${draft.origin?.name})` });
      }
      const inventory: InventoryItem[] = [...draft.inventory, ...originItems.map((t) => ({ ...customItem(t), notes: `Origem: ${draft.origin?.name}` }))];
      const rec = await saveCharacter({ ...draft, name: draft.name.trim(), abilities, inventory, modifiers }, `Personagem "${draft.name.trim()}" criado`, 'criar');
      notify.success('Personagem criado.');
      navigate(`/personagens/${rec.id}`);
    } catch (e) {
      notify.error('Não foi possível salvar o personagem.', (e as Error).message);
      setSaving(false);
    }
  };

  const current = STEPS[step]!;
  const trainedCount = Object.values(draft.skills).filter((x) => x.trained).length;
  const allowedSkills = classInfo.fixed.length + classInfo.alternatives.length + classInfo.choose + Math.max(0, preview?.attributes.find((a) => a.id === 'int')?.total ?? 0);

  const toggleSkill = (id: string, trained: boolean) => set({ skills: { ...draft.skills, [id]: { ...draft.skills[id], trained } } });

  return (
    <>
      <PageHeader
        eyebrow={`Novo personagem • ${adapter.name}`}
        title={draft.name || 'Criador de personagem'}
        subtitle="Siga as etapas na ordem que preferir. Escolhas fora das regras são permitidas, mas ficam sinalizadas na revisão."
        actions={<ButtonLink to="/personagens">Cancelar</ButtonLink>}
      />
      {noPackages && (
        <Card className={s.notice}>
          <strong>Nenhum pacote ativo para {adapter.name}.</strong> Sem pacote não há raças, classes nem fórmulas: instale ou ative um pacote no Armário. Ainda é possível criar uma ficha livre.
        </Card>
      )}
      <nav className={s.steps} aria-label="Etapas">
        {STEPS.map((st, i) => (
          <button key={st.id} type="button" className={cx(s.step, i === step && s.stepActive)} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
            <span className={s.stepNum}>{i + 1}</span> {st.label}
          </button>
        ))}
      </nav>

      <Card className={s.stepBody}>
        <h2 className={s.stepTitle}>{current.label}</h2>

        {current.id === 'conceito' && (
          <div className={s.formGrid}>
            {systemPicker}
            <Field label="Nome do personagem" htmlFor="c-name">
              <TextInput id="c-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Jogador" htmlFor="c-player">
              <TextInput id="c-player" value={draft.player ?? ''} onChange={(e) => set({ player: e.target.value })} />
            </Field>
            <Field label="Nível inicial" htmlFor="c-level">
              <TextInput
                id="c-level"
                type="number"
                min={1}
                max={20}
                value={draft.level}
                onChange={(e) => {
                  const lv = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                  set({ level: lv, classes: draft.classes.map((c, i) => (i === 0 ? { ...c, levels: lv } : c)).slice(0, 1) });
                }}
              />
            </Field>
            <Field label="Progressão" htmlFor="c-prog" help="Nível direto, por pontos de experiência ou por marcos narrativos.">
              <Select id="c-prog" value={draft.progression} onChange={(e) => set({ progression: e.target.value as Draft['progression'] })}>
                <option value="nivel">Por nível</option>
                <option value="xp">Por experiência (XP)</option>
                <option value="marcos">Por marcos</option>
              </Select>
            </Field>
            <Field label="Conceito" htmlFor="c-concept" help="Uma frase sobre quem é o personagem.">
              <TextArea id="c-concept" rows={2} value={draft.concept ?? ''} onChange={(e) => set({ concept: e.target.value })} />
            </Field>
          </div>
        )}

        {current.id === 'raca' && (
          <div className={s.split}>
            <ContentList
              contents={races}
              selected={draft.race?.uid}
              label="Buscar raças"
              onSelect={(rc) => {
                set({ race: refOf(rc) });
                setRaceVariant(0);
                setFreeChoices([]);
                const info = support.raceBonuses(rc.data);
                const fixed = info.variants?.[0]?.fixed ?? info.fixed;
                setRaceSkills([]);
                set({ race: refOf(rc), attributeBonuses: { ...fixed }, raceVariant: info.variants ? 0 : undefined });
              }}
            />
            <div>
              {raceEntry ? (
                <>
                  <h3 className={s.subTitle}>{raceEntry.title}</h3>
                  {raceEntry.summary && <p>{raceEntry.summary}</p>}
                  {raceInfo.variants && (
                    <Field label="Variante" htmlFor="c-variant">
                      <Select
                        id="c-variant"
                        value={raceVariant}
                        onChange={(e) => {
                          setRaceVariant(Number(e.target.value));
                          applyRaceBonuses(Number(e.target.value));
                          set({ raceVariant: Number(e.target.value) });
                        }}
                      >
                        {raceInfo.variants.map((v, i) => (
                          <option key={v.label} value={i}>
                            {v.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  {raceInfo.free && (
                    <Field label={`Escolha ${raceInfo.free.count} atributo(s) para ${signed(raceInfo.free.amount)}`}>
                      <div className={s.chips}>
                        {adapter.attributes
                          .filter((a) => !raceInfo.free!.exclude.includes(a.id))
                          .map((a) => (
                            <Checkbox
                              key={a.id}
                              label={a.label}
                              checked={freeChoices.includes(a.id)}
                              onChange={(e) => {
                                const next = e.target.checked ? [...freeChoices, a.id] : freeChoices.filter((x) => x !== a.id);
                                setFreeChoices(next);
                                applyRaceBonuses(raceVariant, next);
                              }}
                            />
                          ))}
                      </div>
                      {freeChoices.length !== raceInfo.free.count && (
                        <p className={s.warnText}>
                          Selecionados {freeChoices.length} de {raceInfo.free.count}.
                        </p>
                      )}
                    </Field>
                  )}
                  {raceSkillChoice && (
                    <Field label={`Escolha ${raceSkillChoice.count} perícia(s) para ${signed(raceSkillChoice.amount)} (${raceSkillChoice.source})`}>
                      <div className={s.chips}>
                        {contentsOfType(rules, 'pericia').map((sk) => (
                          <Checkbox
                            key={sk.entryId}
                            label={sk.title}
                            checked={raceSkills.includes(sk.entryId)}
                            onChange={(e) => setRaceSkills(e.target.checked ? [...raceSkills, sk.entryId] : raceSkills.filter((x) => x !== sk.entryId))}
                          />
                        ))}
                      </div>
                      {raceSkills.length !== raceSkillChoice.count && (
                        <p className={s.warnText}>
                          Selecionadas {raceSkills.length} de {raceSkillChoice.count}.
                        </p>
                      )}
                    </Field>
                  )}
                  <p>
                    <strong>Bônus aplicados:</strong>{' '}
                    {adapter.attributes
                      .filter((a) => draft.attributeBonuses[a.id])
                      .map((a) => `${a.abbr} ${signed(draft.attributeBonuses[a.id]!)}`)
                      .join(', ') || 'nenhum'}
                  </p>
                  {support.raceAbilities(raceEntry).length > 0 && (
                    <p>
                      <strong>Habilidades:</strong> {support.raceAbilities(raceEntry).join(', ')}
                    </p>
                  )}
                </>
              ) : (
                <p className={uiStyles.muted}>Escolha uma raça na lista.</p>
              )}
            </div>
          </div>
        )}

        {current.id === 'classe' && (
          <div className={s.split}>
            <ContentList
              contents={classes}
              selected={draft.classes[0]?.uid}
              label="Buscar classes"
              onSelect={(rc) => {
                const info = support.classSkills(rc.data, rules);
                const skills: Draft['skills'] = {};
                for (const id of info.fixed) skills[id] = { trained: true };
                for (const alt of info.alternatives) skills[alt[0]!] = { trained: true };
                set({ classes: [{ ...refOf(rc), levels: level }], skills });
              }}
            />
            <div>
              {classEntry ? (
                <>
                  <h3 className={s.subTitle}>{classEntry.title}</h3>
                  {classEntry.summary && <p>{classEntry.summary}</p>}
                  <dl className={s.defList}>
                    {Object.entries(classEntry.mechanics?.fields ?? {}).map(([k, v]) => (
                      <div key={k}>
                        <dt>{adapter.entryTypes.find((t) => t.id === 'classe')?.fields.find((f) => f.key === k)?.label ?? k}</dt>
                        <dd>{Array.isArray(v) ? v.join(', ') : String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className={uiStyles.muted}>Escolha uma classe na lista. Outras classes (multiclasse) podem ser adicionadas ao subir de nível.</p>
              )}
            </div>
          </div>
        )}

        {current.id === 'atributos' && (
          <>
            <Field label="Método" htmlFor="c-method">
              <Select id="c-method" value={draft.attributeMethod} onChange={(e) => set({ attributeMethod: e.target.value as Draft['attributeMethod'] })}>
                <option value="pontos" disabled={!pb}>
                  Compra de pontos{pb ? ` (${pb.budget} pontos)` : ' (o pacote não define)'}
                </option>
                <option value="rolagem" disabled={!support.attributeRoll}>
                  Rolagem ({support.attributeRoll})
                </option>
                <option value="livre">Livre</option>
              </Select>
            </Field>
            {draft.attributeMethod === 'pontos' && pb && (
              <p>
                Pontos gastos:{' '}
                <strong>
                  {adapter.attributes.reduce((sum, a) => sum + (pb.costs[draft.baseAttributes[a.id] ?? 0] ?? 0), 0)} / {pb.budget}
                </strong>
              </p>
            )}
            {draft.attributeMethod === 'rolagem' && (
              <Button
                icon="dice"
                onClick={() => {
                  const values: Record<string, number> = {};
                  const shown: string[] = [];
                  for (const a of adapter.attributes) {
                    const r = rollFormula(support.attributeRoll!);
                    values[a.id] = support.rollToValue?.(rules, r.total) ?? r.total;
                    shown.push(`${a.abbr} ${r.total}`);
                  }
                  set({ baseAttributes: values });
                  notify.info('Atributos rolados', shown.join(' • '));
                }}
              >
                Rolar todos os atributos
              </Button>
            )}
            <table className={cx(uiStyles.table, s.attrTable)}>
              <thead>
                <tr>
                  <th>Atributo</th>
                  <th>Base</th>
                  <th>Bônus</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {adapter.attributes.map((a) => {
                  const base = draft.baseAttributes[a.id] ?? 0;
                  const bonus = draft.attributeBonuses[a.id] ?? 0;
                  return (
                    <tr key={a.id}>
                      <td>{a.label}</td>
                      <td>
                        {draft.attributeMethod === 'pontos' && pb ? (
                          <Select aria-label={`${a.label} (base)`} value={base} onChange={(e) => set({ baseAttributes: { ...draft.baseAttributes, [a.id]: Number(e.target.value) } })}>
                            {Object.keys(pb.costs)
                              .map(Number)
                              .sort((x, y) => x - y)
                              .map((v) => (
                                <option key={v} value={v}>
                                  {signed(v)} (custo {pb.costs[v]})
                                </option>
                              ))}
                          </Select>
                        ) : (
                          <TextInput
                            aria-label={`${a.label} (base)`}
                            type="number"
                            className={s.numInput}
                            value={base}
                            onChange={(e) => set({ baseAttributes: { ...draft.baseAttributes, [a.id]: Number(e.target.value) || 0 } })}
                          />
                        )}
                      </td>
                      <td>
                        <TextInput
                          aria-label={`${a.label} (bônus)`}
                          type="number"
                          className={s.numInput}
                          value={bonus}
                          onChange={(e) => set({ attributeBonuses: { ...draft.attributeBonuses, [a.id]: Number(e.target.value) || 0 } })}
                        />
                      </td>
                      <td className={s.total}>{signed(base + bonus)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}

        {current.id === 'origem' && (
          <div className={s.split}>
            <ContentList
              contents={origins}
              selected={draft.origin?.uid}
              label="Buscar origens"
              onSelect={(rc) => {
                set({ origin: refOf(rc) });
                setOriginItems(support.originInfo(rc.data).items);
                setOriginPicks([]);
                setOriginFreePower({});
              }}
            />
            <div>
              {originEntry ? (
                <>
                  <h3 className={s.subTitle}>{originEntry.title}</h3>
                  {originEntry.summary && <p>{originEntry.summary}</p>}
                  {originInfo.items.length > 0 && (
                    <Field label="Itens da origem (vão para o inventário)">
                      <div className={uiStyles.stack}>
                        {originInfo.items.map((it) => (
                          <Checkbox
                            key={it}
                            label={it}
                            checked={originItems.includes(it)}
                            onChange={(e) => setOriginItems(e.target.checked ? [...originItems, it] : originItems.filter((x) => x !== it))}
                          />
                        ))}
                      </div>
                    </Field>
                  )}
                  {originInfo.benefits.length > 0 && (
                    <Field label={`Benefícios: escolha ${originBenefitCount}`}>
                      <div className={uiStyles.stack}>
                        {[...(originInfo.skills ?? []).map((n) => `pericia:${n}`), ...(originInfo.powers ?? []).map((n) => `poder:${n}`)].map((key) => {
                          const name = key.slice(key.indexOf(':') + 1);
                          const isSkill = key.startsWith('pericia:');
                          const skill = isSkill ? findByTitle(rules.contents, 'pericia', name.replace(/\s*\(.*\)$/, '')) : undefined;
                          const cat = isSkill ? undefined : freePowerCategory(name);
                          const pc = isSkill || cat ? undefined : originPowerContent(name);
                          return (
                            <div key={key}>
                              <Checkbox
                                label={`${name} (${isSkill ? 'perícia' : pc && pc.data.category === 'poderes-origem' ? `poder da origem: ${pc.title}` : 'poder'})`}
                                checked={originPicks.includes(key)}
                                onChange={(e) => {
                                  setOriginPicks(e.target.checked ? [...originPicks, key] : originPicks.filter((x) => x !== key));
                                  if (skill) toggleSkill(skill.entryId, e.target.checked);
                                }}
                              />
                              {cat && originPicks.includes(key) && (
                                <Select aria-label={name} value={originFreePower[name] ?? ''} onChange={(e) => setOriginFreePower({ ...originFreePower, [name]: e.target.value })}>
                                  <option value="">— escolha —</option>
                                  {rules.contents
                                    .filter((x) => x.type === 'poder' && x.data.category === `poderes-${cat.toLowerCase()}`)
                                    .map((x) => (
                                      <option key={x.uid} value={x.uid}>
                                        {x.title}
                                      </option>
                                    ))}
                                </Select>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {!(originInfo.skills?.length || originInfo.powers?.length) && (
                        <ul>
                          {originInfo.benefits.map((b) => (
                            <li key={b}>{b}</li>
                          ))}
                        </ul>
                      )}
                      {(originInfo.skills?.length || originInfo.powers?.length) && originPicks.length !== originBenefitCount ? (
                        <p className={s.warnText}>
                          Selecionados {originPicks.length} de {originBenefitCount}.
                        </p>
                      ) : null}
                    </Field>
                  )}
                </>
              ) : (
                <p className={uiStyles.muted}>Escolha uma origem na lista (opcional).</p>
              )}
            </div>
          </div>
        )}

        {current.id === 'pericias' && (
          <>
            <p>
              Treinadas: <strong>{trainedCount}</strong> — a classe concede {allowedSkills} (fixas, escolhas e Inteligência), além das que vierem da origem.{' '}
              {trainedCount > allowedSkills + 2 && <Badge tone="warning">acima do permitido</Badge>}
            </p>
            {classInfo.alternatives.map((alt, i) => (
              <Field key={i} label="Escolha uma" htmlFor={`alt-${i}`}>
                <Select
                  id={`alt-${i}`}
                  value={alt.find((id) => draft.skills[id]?.trained) ?? ''}
                  onChange={(e) => {
                    const skills = { ...draft.skills };
                    for (const id of alt) skills[id] = { ...skills[id], trained: id === e.target.value };
                    set({ skills });
                  }}
                >
                  {alt.map((id) => (
                    <option key={id} value={id}>
                      {rules.contents.find((c) => c.type === 'pericia' && c.entryId === id)?.title ?? id}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
            <div className={s.skillGrid}>
              {(preview?.skills ?? []).map((sk) => (
                <Checkbox
                  key={sk.id}
                  checked={sk.trained}
                  disabled={classInfo.fixed.includes(sk.id)}
                  onChange={(e) => toggleSkill(sk.id, e.target.checked)}
                  label={
                    <>
                      {sk.name} <span className={uiStyles.muted}>({sk.attribute})</span> {sk.classSkill && <Badge tone="accent">classe</Badge>}{' '}
                      <span className={s.total}>{signed(sk.total)}</span>
                    </>
                  }
                />
              ))}
            </div>
          </>
        )}

        {current.id === 'divindade' && (
          <div className={s.split}>
            <ContentList
              contents={deities}
              selected={draft.deity?.uid}
              label="Buscar divindades"
              onSelect={(rc) => {
                set({ deity: refOf(rc) });
                setDeityPower('');
              }}
            />
            <div>
              {deityEntry ? (
                <>
                  <h3 className={s.subTitle}>{deityEntry.title}</h3>
                  {deityEntry.summary && <p>{deityEntry.summary}</p>}
                  <Field label="Poder concedido" htmlFor="c-power" help="Devotos escolhem um poder concedido (se a classe/raça permitir).">
                    <Select id="c-power" value={deityPower} onChange={(e) => setDeityPower(e.target.value)}>
                      <option value="">Nenhum</option>
                      {support.deityPowers(deityEntry).map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Button variant="ghost" size="sm" onClick={() => (set({ deity: undefined }), setDeityPower(''))}>
                    Sem divindade
                  </Button>
                </>
              ) : (
                <p className={uiStyles.muted}>Devoção é opcional.</p>
              )}
            </div>
          </div>
        )}

        {current.id === 'equipamento' && (
          <>
            <div className={uiStyles.row}>
              <Field label="Dinheiro" htmlFor="c-money" help={moneyFormula ? `Dinheiro inicial do nível ${level}: ${moneyFormula}` : undefined}>
                <TextInput id="c-money" type="number" className={s.numInput} value={draft.money} onChange={(e) => set({ money: Number(e.target.value) || 0 })} />
              </Field>
              {moneyFormula && (
                <Button
                  icon="dice"
                  onClick={() => {
                    const r = rollFormula(moneyFormula);
                    set({ money: r.total });
                    notify.info(`Dinheiro inicial: ${r.total}`, `${moneyFormula}: [${r.dice.flatMap((d) => d.rolls).join(', ')}]`);
                  }}
                >
                  {/d/.test(moneyFormula) ? 'Rolar dinheiro inicial' : 'Usar valor da tabela'}
                </Button>
              )}
            </div>
            <div className={uiStyles.row}>
              <Button icon="plus" onClick={() => setPickerOpen(true)}>
                Adicionar do pacote
              </Button>
            </div>
            <ItemsMini items={draft.inventory} onChange={(inventory) => set({ inventory })} />
            {originItems.length > 0 && <p className={uiStyles.muted}>Itens da origem que serão incluídos: {originItems.join(', ')}.</p>}
            <ContentPickerDialog
              open={pickerOpen}
              onClose={() => setPickerOpen(false)}
              title="Equipamento"
              system={draft.system}
              contents={rules.contents.filter((c) => ['arma', 'armadura', 'item'].includes(c.type))}
              onPick={(rc) => {
                set({ inventory: [...draft.inventory, itemFromContent(rc)] });
                setPickerOpen(false);
              }}
            />
          </>
        )}

        {current.id === 'revisao' && preview && (
          <div className={s.review}>
            <div>
              <h3 className={s.subTitle}>{draft.name || 'Sem nome'}</h3>
              <p>
                {[draft.race?.name, draft.classes.map((c) => `${c.name} ${c.levels}`).join(' / '), draft.origin?.name, draft.deity?.name].filter(Boolean).join(' • ') ||
                  'Construção incompleta'}
              </p>
              <div className={s.statRow}>
                {preview.attributes.map((a) => (
                  <div key={a.id} className={s.stat}>
                    <span className={s.statLabel}>{a.abbr}</span>
                    <span className={s.statValue}>{signed(a.total)}</span>
                  </div>
                ))}
              </div>
              <div className={s.statRow}>
                {adapter.derivedKeys
                  .filter((k) => k.key in preview.derived.values && k.key !== 'meioNivel')
                  .map((k) => (
                    <div key={k.key} className={s.stat}>
                      <span className={s.statLabel}>{k.label}</span>
                      <span className={s.statValue}>{preview.derived.values[k.key]}</span>
                    </div>
                  ))}
              </div>
              {draft.concept && <Markdown source={draft.concept} />}
            </div>
            <div>
              <h3 className={s.subTitle}>Validação</h3>
              <IssueList issues={preview.issues} />
            </div>
          </div>
        )}
      </Card>

      <div className={s.wizardNav}>
        <Button icon="history" disabled={step === 0} onClick={() => setStep(step - 1)}>
          Anterior
        </Button>
        {step < STEPS.length - 1 ? (
          <Button variant="primary" onClick={() => setStep(step + 1)}>
            Próximo: {STEPS[step + 1]!.label}
          </Button>
        ) : (
          <Button variant="primary" icon="check" disabled={saving} onClick={finish}>
            Criar personagem
          </Button>
        )}
      </div>
    </>
  );
}

function ItemsMini({ items, onChange }: { items: InventoryItem[]; onChange: (items: InventoryItem[]) => void }) {
  const [name, setName] = useState('');
  return (
    <>
      {items.length > 0 && (
        <ul className={s.miniList}>
          {items.map((it) => (
            <li key={it.id}>
              <TextInput
                type="number"
                min={1}
                className={s.numInput}
                aria-label={`Quantidade de ${it.name}`}
                value={it.qty}
                onChange={(e) => onChange(items.map((x) => (x.id === it.id ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))}
              />
              <span>{it.name}</span>
              <Button size="sm" variant="ghost" icon="trash" iconOnly onClick={() => onChange(items.filter((x) => x.id !== it.id))}>
                Remover {it.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className={uiStyles.row}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onChange([...items, customItem(name.trim())]);
          setName('');
        }}
      >
        <TextInput aria-label="Item personalizado" placeholder="Item personalizado" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" icon="plus">
          Adicionar
        </Button>
      </form>
    </>
  );
}
