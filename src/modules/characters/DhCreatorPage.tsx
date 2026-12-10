/**
 * Criador de personagem de Daggerheart, nos nove passos de "Criação de Personagem":
 * classe e subclasse, herança (ancestralidade e comunidade), atributos, informações
 * adicionais (Evasão e Esperança), equipamento, origem, Experiências, cartas de
 * domínio e vínculos. Números (distribuição de atributos, Esperança inicial, valor
 * das Experiências) e textos (cartas, perguntas da classe) vêm do pacote.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { newCharacter, saveCharacter } from '@/core/characters/repository';
import { contentsOfType, findContent, type SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord } from '@/core/characters/types';
import { notify } from '@/core/notifications/notify';
import type { SystemAdapter } from '@/systems/types';
import { ancestryFeatures, attributeArray, classDomains, classItemOptions, classQuestions, DH_ATTRS, domainCards, subclassDetails } from '@/systems/daggerheart/character';
import { dhEquipment, itemFromEquipment, type DhEquipment } from '@/systems/daggerheart/equipment';
import { Button, ButtonLink, Card, Field, Markdown, PageHeader, Select, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { createId } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import { ContentList } from './components/ContentPicker';
import { IssueList } from './components/IssueList';
import { refOf } from './helpers';
import { signed, useComputedSheet } from './useCharacterData';
import s from './characters.module.css';

const STEPS = [
  { id: 'classe', label: 'Classe' },
  { id: 'heranca', label: 'Herança' },
  { id: 'atributos', label: 'Atributos' },
  { id: 'informacoes', label: 'Informações adicionais' },
  { id: 'equipamento', label: 'Equipamento' },
  { id: 'origem', label: 'Origem' },
  { id: 'experiencias', label: 'Experiências' },
  { id: 'cartas', label: 'Cartas' },
  { id: 'vinculos', label: 'Vínculos' },
  { id: 'revisao', label: 'Revisão' },
] as const;
const CARDS_AT_START = 2;

type Draft = ReturnType<typeof newCharacter>;

export function DhCreatorPage({
  draft,
  setDraft,
  rules,
  adapter,
  systemPicker,
}: {
  draft: Draft;
  setDraft: (fn: (d: Draft) => Draft) => void;
  rules: SystemRules;
  adapter: SystemAdapter;
  systemPicker: ReactNode;
}) {
  const [step, setStep] = useState(0);
  const [cards, setCards] = useState<string[]>([]);
  const [gender, setGender] = useState('');
  const [appearance, setAppearance] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [bonds, setBonds] = useState('');
  const [classItem, setClassItem] = useState('');
  // Ancestralidade Mista: segunda ancestralidade, nome escolhido e de qual vem a primeira habilidade.
  const [mixed, setMixed] = useState(false);
  const [race2, setRace2] = useState('');
  const [mixName, setMixName] = useState('');
  const [firstFrom, setFirstFrom] = useState<'a' | 'b'>('a');
  // Atributos já distribuídos (os não escolhidos ficam em branco).
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const preview = useComputedSheet(draft as CharacterRecord, rules);
  const equipment = useMemo(() => dhEquipment(rules), [rules]);

  const classes = contentsOfType(rules, 'classe');
  const ancestries = contentsOfType(rules, 'ancestralidade');
  const communities = contentsOfType(rules, 'comunidade');
  const classRc = findContent(rules, draft.classes[0]?.uid);
  const subclasses = subclassDetails(classRc?.data);
  const domains = classDomains(classRc?.data);
  const questions = classQuestions(classRc?.data);
  const itemOptions = classItemOptions(classRc?.data);
  const domainKey = domains.join('|');
  const cardOptions = useMemo(() => domainCards(rules.contents, domainKey ? domainKey.split('|') : [], 1), [rules.contents, domainKey]);
  const originStep = STEPS.findIndex((x) => x.id === 'origem');
  const arr = attributeArray(rules);
  const expCount = Number(rules.formulas.experienciasIniciais);
  const expValue = Number(rules.formulas.experienciaValor);
  const experiences = draft.experiences ?? [];
  const tier1 = (pred: (e: DhEquipment) => boolean) => equipment.filter((e) => e.tier === 1 && pred(e));
  const equippedOf = (pred: (e: (typeof draft.inventory)[number]) => boolean) => draft.inventory.find(pred);

  const setEquip = (slot: 'principal' | 'secundária' | 'armadura', name: string) => {
    const keep = draft.inventory.filter((it) => (slot === 'armadura' ? it.kind !== 'armadura' : !(it.kind === 'arma' && it.fields?.categoriaArma === slot)));
    const e = equipment.find((x) => x.tier === 1 && x.name === name && (slot === 'armadura' ? x.kind === 'armadura' : x.group === slot));
    set({ inventory: e ? [...keep, itemFromEquipment(e)] : keep });
  };

  const raceA = findContent(rules, draft.race?.uid);
  const raceB = mixed && race2 ? findContent(rules, race2) : undefined;
  const featA = ancestryFeatures(raceA?.data);
  const featB = ancestryFeatures(raceB?.data);
  /** Habilidades da ancestralidade mista: a primeira de uma e a segunda da outra. */
  type Feat = { rc: NonNullable<typeof raceA>; f: { name: string; text: string } | undefined };
  const mixedFeatures: Feat[] =
    raceA && raceB
      ? firstFrom === 'a'
        ? [{ rc: raceA, f: featA[0] }, { rc: raceB, f: featB[1] }]
        : [{ rc: raceB, f: featB[0] }, { rc: raceA, f: featA[1] }]
      : [];

  const finish = async () => {
    if (!draft.name.trim()) {
      notify.warning('Dê um nome ao personagem antes de criar.');
      setStep(originStep);
      return;
    }
    if (mixed && !raceB) {
      notify.warning('Escolha a segunda ancestralidade ou desmarque "Ancestralidade mista".');
      setStep(STEPS.findIndex((x) => x.id === 'heranca'));
      return;
    }
    setSaving(true);
    try {
      const abilities = [...draft.abilities];
      for (const { rc, f } of mixedFeatures) if (f) abilities.push({ id: createId(), uid: rc.uid, name: f.name, source: `Ancestralidade (${rc.title})`, level: 1, notes: f.text });
      const mixLabel = raceA && raceB ? mixName.trim() || `${raceA.title}-${raceB.title}` : '';
      for (const uid of cards) {
        const rc = cardOptions.find((c) => c.uid === uid);
        if (rc) abilities.push({ id: createId(), uid: rc.uid, name: rc.title, source: `Carta de domínio (${String(rc.data.mechanics?.fields?.dominio ?? '')})`, level: Number(rc.data.mechanics?.fields?.nivel) || 1 });
      }
      const inventory = classItem ? [...draft.inventory, { id: createId(), name: classItem, kind: 'outro', qty: 1, slots: 0, equipped: false }] : draft.inventory;
      const answered = questions.origem.filter((q) => answers[q]?.trim());
      const story = [
        draft.story,
        mixLabel && `**Ancestralidade:** ${mixLabel} (${raceA!.title} e ${raceB!.title})`,
        gender.trim() && `**Gênero e pronomes:** ${gender.trim()}`,
        appearance.trim() && `## Aparência\n\n${appearance.trim()}`,
        answered.length > 0 && `## Origem\n\n${answered.map((q) => `**${q}**\n${answers[q]!.trim()}`).join('\n\n')}`,
        bonds.trim() && `## Vínculos\n\n${bonds.trim()}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      const hope = Number(rules.formulas.esperancaInicial);
      const resources = Number.isFinite(hope) ? { ...draft.resources, esperanca: { current: hope, temp: 0 } } : draft.resources;
      const race = mixLabel && draft.race ? { ...draft.race, name: mixLabel } : draft.race;
      const choices = raceA && raceB ? { ...(draft.choices ?? {}), 'dh.ancestralidadeMista': [raceA.uid, raceB.uid] } : draft.choices;
      const rec = await saveCharacter({ ...draft, race, choices, name: draft.name.trim(), abilities, inventory, story, resources, experiences: experiences.filter((x) => x.name.trim()) }, `Personagem "${draft.name.trim()}" criado`, 'criar');
      notify.success('Personagem criado.');
      navigate(`/personagens/${rec.id}`);
    } catch (e) {
      notify.error('Não foi possível salvar o personagem.', (e as Error).message);
      setSaving(false);
    }
  };

  const current = STEPS[step]!;
  const remaining = arr ? [...arr] : null;
  if (remaining) for (const v of Object.values(picked)) { const i = remaining.indexOf(v); if (i >= 0) remaining.splice(i, 1); }
  /** Valores que ainda cabem no atributo: os que sobraram da distribuição e o que ele já tem. */
  const valuesFor = (id: string) => {
    const left = [...(remaining ?? [])];
    if (picked[id] !== undefined) left.push(picked[id]!);
    return [...new Set(left)].sort((x, y) => y - x);
  };
  const pickAttr = (id: string, raw: string) => {
    const next = { ...picked };
    if (raw === '') delete next[id];
    else next[id] = Number(raw);
    setPicked(next);
    set({ attributeMethod: 'pontos', baseAttributes: Object.fromEntries(DH_ATTRS.map((a) => [a.id, next[a.id] ?? 0])) });
  };

  return (
    <>
      <PageHeader
        eyebrow={`Novo personagem • ${adapter.name}`}
        title={draft.name || 'Criador de personagem'}
        subtitle="As etapas podem ser feitas em qualquer ordem. Escolhas fora das regras são marcadas na revisão."
        actions={<ButtonLink to="/personagens">Cancelar</ButtonLink>}
      />
      {rules.packageIds.length === 0 && (
        <Card className={s.notice}>
          <strong>Nenhum pacote ativo para {adapter.name}.</strong> Sem pacote não há classes nem fórmulas: instale ou ative um pacote em Pacotes.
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

        {current.id === 'classe' && (
          <>
            <div className={s.formGrid}>
              {systemPicker}
              <Field label="Jogador" htmlFor="c-player">
                <TextInput id="c-player" value={draft.player ?? ''} onChange={(e) => set({ player: e.target.value })} />
              </Field>
            </div>
            <p className={uiStyles.muted}>A classe dá acesso a habilidades e feitiços; a subclasse define no que o personagem vai focar.</p>
            <div className={s.split}>
            <ContentList contents={classes} selected={draft.classes[0]?.uid} label="Buscar classes" onSelect={(rc) => set({ classes: [{ ...refOf(rc), levels: 1 }], subclass: undefined })} />
            <div>
              {classRc ? (
                <>
                  <h3 className={s.subTitle}>{classRc.title}</h3>
                  <p className={uiStyles.muted}>
                    Domínios: {domains.join(' e ') || '—'} • Evasão inicial {String(classRc.data.mechanics?.fields?.evasaoInicial ?? '—')} • PV iniciais {String(classRc.data.mechanics?.fields?.pvIniciais ?? '—')}
                  </p>
                  {classRc.data.summary && <Markdown source={classRc.data.summary} />}
                  <fieldset className={s.subclassGroup}>
                    <legend className={s.subTitle}>Subclasse</legend>
                    <div className={s.subclassGrid}>
                      {subclasses.map((x) => {
                        const on = draft.subclass?.name === x.name;
                        return (
                          <div key={x.name} className={cx(s.subclassCard, on && s.subclassCardActive)}>
                            <label className={s.subclassName}>
                              <input type="radio" name="dh-subclasse" checked={on} onChange={() => set({ subclass: { uid: classRc.uid, name: x.name } })} />
                              {x.name}
                            </label>
                            {x.intro && <Markdown source={x.intro} />}
                            {x.foundation.map((f) => (
                              <div key={f.title}>
                                <h4 className={s.subclassPart}>{f.title}</h4>
                                <Markdown source={f.content} />
                              </div>
                            ))}
                            {x.later.length > 0 && (
                              <details>
                                <summary>Ao subir de nível: {x.later.map((f) => f.title).join(' e ')}</summary>
                                {x.later.map((f) => (
                                  <div key={f.title}>
                                    <h4 className={s.subclassPart}>{f.title}</h4>
                                    <Markdown source={f.content} />
                                  </div>
                                ))}
                              </details>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              ) : (
                <p className={uiStyles.muted}>Escolha uma classe.</p>
              )}
            </div>
            </div>
          </>
        )}

        {current.id === 'heranca' && (
          <>
            <p className={uiStyles.muted}>A herança é a combinação de uma ancestralidade e uma comunidade: a aparência física do personagem e o ambiente onde ele cresceu.</p>
            <div className={s.split}>
              <div>
                <h3 className={s.subTitle}>Ancestralidade{draft.race ? `: ${draft.race.name}` : ''}</h3>
                <ContentList contents={ancestries} selected={draft.race?.uid} label="Buscar ancestralidades" onSelect={(rc) => (set({ race: refOf(rc) }), rc.uid === race2 && setRace2(''))} />
                <label className={s.inlineCheck}>
                  <input type="checkbox" checked={mixed} onChange={(e) => setMixed(e.target.checked)} />
                  Ancestralidade mista (o personagem descende de duas ancestralidades)
                </label>
                {mixed && (
                  <div className={s.mixBox}>
                    <h4 className={s.subclassPart}>Segunda ancestralidade{raceB ? `: ${raceB.title}` : ''}</h4>
                    <ContentList contents={ancestries.filter((x) => x.uid !== draft.race?.uid)} selected={race2} label="Buscar a segunda ancestralidade" onSelect={(rc) => setRace2(rc.uid)} />
                    <Field label="Como o personagem se vê" htmlFor="c-mix" help="Ex.: “goblinorc” ou “goblin (com sangue de orc)”. Vai para a história.">
                      <TextInput id="c-mix" value={mixName} onChange={(e) => setMixName(e.target.value)} />
                    </Field>
                    {raceA && raceB && (
                      <fieldset className={s.subclassGroup}>
                        <legend className={s.subclassPart}>Habilidades: a primeira de uma ancestralidade e a segunda da outra</legend>
                        {(['a', 'b'] as const).map((k) => {
                          const [x, y] = k === 'a' ? [raceA, raceB] : [raceB, raceA];
                          const [fx, fy] = k === 'a' ? [featA[0], featB[1]] : [featB[0], featA[1]];
                          return (
                            <label key={k} className={s.inlineCheck}>
                              <input type="radio" name="dh-mix" checked={firstFrom === k} onChange={() => setFirstFrom(k)} />
                              {fx?.name ?? '?'} ({x.title}) e {fy?.name ?? '?'} ({y.title})
                            </label>
                          );
                        })}
                      </fieldset>
                    )}
                  </div>
                )}
              </div>
              <div>
                <h3 className={s.subTitle}>Comunidade{draft.origin ? `: ${draft.origin.name}` : ''}</h3>
                <ContentList contents={communities} selected={draft.origin?.uid} label="Buscar comunidades" onSelect={(rc) => set({ origin: refOf(rc) })} />
              </div>
            </div>
          </>
        )}

        {current.id === 'atributos' && (
          <>
            {arr ? (
              <p>
                Distribua os modificadores {arr.map(signed).join(', ')} entre os seis atributos.{' '}
                {remaining && remaining.length > 0 && <span className={uiStyles.muted}>Faltam: {remaining.map(signed).join(', ')}.</span>}
              </p>
            ) : (
              <p className={uiStyles.muted}>O pacote ativo não define a distribuição de atributos; os valores são livres.</p>
            )}
            <div className={s.attrGrid}>
              {DH_ATTRS.map((a) => (
                <Field key={a.id} label={a.label} htmlFor={`c-attr-${a.id}`}>
                  {arr ? (
                    <Select id={`c-attr-${a.id}`} value={picked[a.id] ?? ''} onChange={(e) => pickAttr(a.id, e.target.value)}>
                      <option value="">—</option>
                      {valuesFor(a.id).map((v) => (
                        <option key={v} value={v}>
                          {signed(v)}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <TextInput
                      id={`c-attr-${a.id}`}
                      type="number"
                      value={draft.baseAttributes[a.id] ?? 0}
                      onChange={(e) => set({ attributeMethod: 'livre', baseAttributes: { ...draft.baseAttributes, [a.id]: Number(e.target.value) || 0 } })}
                    />
                  )}
                </Field>
              ))}
            </div>
          </>
        )}

        {current.id === 'informacoes' && (
          <>
            <p className={uiStyles.muted}>Anote a Evasão inicial da classe; o personagem começa com Pontos de Esperança.</p>
            <div className={s.statRow}>
              <div className={s.stat}>
                <span className={s.statLabel}>Evasão</span>
                <span className={s.statValue}>{preview && 'evasao' in preview.derived.values ? preview.derived.values.evasao : '—'}</span>
              </div>
              <div className={s.stat}>
                <span className={s.statLabel}>Esperança</span>
                <span className={s.statValue}>{Number.isFinite(Number(rules.formulas.esperancaInicial)) ? Number(rules.formulas.esperancaInicial) : '—'}</span>
              </div>
            </div>
            {!classRc && <p className={uiStyles.muted}>Escolha a classe para ver a Evasão inicial.</p>}
          </>
        )}

        {current.id === 'equipamento' && (
          <div className={s.formGrid}>
            {equipment.length === 0 && <p className={uiStyles.muted}>Nenhuma tabela de armas ou armaduras nos pacotes ativos.</p>}
            {(['principal', 'secundária'] as const).map((slot) => (
              <Field key={slot} label={`Arma ${slot} (1º patamar)`} htmlFor={`c-w-${slot}`}>
                <Select id={`c-w-${slot}`} value={equippedOf((it) => it.kind === 'arma' && it.fields?.categoriaArma === slot)?.name ?? ''} onChange={(e) => setEquip(slot, e.target.value)}>
                  <option value="">—</option>
                  {tier1((x) => x.kind === 'arma' && x.group === slot).map((x) => (
                    <option key={x.name} value={x.name}>
                      {x.name} — {String(x.fields.atributo)}, {String(x.fields.dano)}, {String(x.fields.empunhadura)}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
            <Field label="Armadura (1º patamar)" htmlFor="c-armor">
              <Select id="c-armor" value={equippedOf((it) => it.kind === 'armadura')?.name ?? ''} onChange={(e) => setEquip('armadura', e.target.value)}>
                <option value="">—</option>
                {tier1((x) => x.kind === 'armadura').map((x) => (
                  <option key={x.name} value={x.name}>
                    {x.name} — limiares {String(x.fields.limiares)}, armadura {String(x.fields.pontuacaoArmadura)}
                  </option>
                ))}
              </Select>
            </Field>
            {itemOptions.length > 0 && (
              <Field label="Item de classe" htmlFor="c-class-item" help="Vai para o inventário.">
                <Select id="c-class-item" value={classItem} onChange={(e) => setClassItem(e.target.value)}>
                  <option value="">—</option>
                  {itemOptions.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
        )}

        {current.id === 'origem' && (
          <>
          <div className={s.originGrid}>
            <Field label="Nome do personagem" htmlFor="c-name">
              <TextInput id="c-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Gênero e pronomes" htmlFor="c-gender">
              <TextInput id="c-gender" value={gender} onChange={(e) => setGender(e.target.value)} />
            </Field>
            <Field label="Conceito" htmlFor="c-concept" help="Uma frase sobre quem é o personagem.">
              <TextArea id="c-concept" rows={3} value={draft.concept ?? ''} onChange={(e) => set({ concept: e.target.value })} />
            </Field>
            <Field label="Aparência e postura" htmlFor="c-look" help="Use as opções de descrição da ficha da classe ou crie as suas.">
              <TextArea id="c-look" rows={3} value={appearance} onChange={(e) => setAppearance(e.target.value)} />
            </Field>
          </div>
          <h3 className={s.subTitle}>Perguntas de origem</h3>
          {questions.origem.length === 0 && <p className={uiStyles.muted}>{classRc ? 'A classe não traz perguntas de origem no pacote.' : 'Escolha a classe para ver as perguntas de origem.'}</p>}
          <div className={s.questionList}>
            {questions.origem.map((q, i) => (
              <Field key={q} label={q} htmlFor={`c-q-${i}`}>
                <TextArea id={`c-q-${i}`} rows={2} value={answers[q] ?? ''} onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })} />
              </Field>
            ))}
          </div>
          </>
        )}

        {current.id === 'experiencias' && (
          <>
            <p className={uiStyles.muted}>
              {Number.isFinite(expCount) ? `Crie ${expCount} Experiências` : 'Crie suas Experiências'}
              {Number.isFinite(expValue) ? `, cada uma com ${signed(expValue)}.` : '.'}
            </p>
            <div className={s.formGrid}>
              {Array.from({ length: Math.max(Number.isFinite(expCount) ? expCount : 2, experiences.length) }, (_, i) => (
                <Field key={i} label={`Experiência ${i + 1}`} htmlFor={`c-exp-${i}`}>
                  <TextInput
                    id={`c-exp-${i}`}
                    value={experiences[i]?.name ?? ''}
                    onChange={(e) => {
                      const next = [...experiences];
                      next[i] = { id: next[i]?.id ?? createId(), name: e.target.value, value: next[i]?.value ?? (Number.isFinite(expValue) ? expValue : 0) };
                      set({ experiences: next });
                    }}
                  />
                </Field>
              ))}
            </div>
          </>
        )}

        {current.id === 'cartas' && (
          <>
            <p className={uiStyles.muted}>
              Escolha {CARDS_AT_START} cartas de nível 1 dos domínios da classe{domains.length ? ` (${domains.join(' e ')})` : ''}. Se dividirem o baralho, combine com os outros jogadores para não escolherem as mesmas cartas. Escolhidas: {cards.length} de {CARDS_AT_START}.
            </p>
            {!classRc ? (
              <p className={uiStyles.muted}>Escolha a classe para ver as cartas.</p>
            ) : cardOptions.length === 0 ? (
              <p className={uiStyles.muted}>Nenhuma carta de domínio nos pacotes ativos.</p>
            ) : (
              <ul className={s.pickList} aria-label="Cartas de domínio">
                {cardOptions.map((c) => {
                  const on = cards.includes(c.uid);
                  const f = c.data.mechanics?.fields ?? {};
                  return (
                    <li key={c.uid}>
                      <button
                        type="button"
                        aria-pressed={on}
                        disabled={!on && cards.length >= CARDS_AT_START}
                        className={cx(s.pickItem, on && s.pickItemActive)}
                        onClick={() => setCards(on ? cards.filter((x) => x !== c.uid) : [...cards, c.uid])}
                      >
                        <span className={s.pickTitle}>
                          {c.title} <span className={uiStyles.muted}>{[String(f.dominio ?? ''), String(f.tipoCarta ?? ''), `custo de troca ${String(f.custoRecordar ?? '—')}`].filter(Boolean).join(' · ')}</span>
                        </span>
                        {c.data.summary && <span className={s.pickSummary}>{c.data.summary}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {current.id === 'vinculos' && (
          <>
            <p className={uiStyles.muted}>Faça perguntas aos outros personagens da mesa (as da classe ou as suas) e discutam como se conheceram, o que os uniu e por que viajam juntos.</p>
            {questions.vinculos.length > 0 && (
              <ul>
                {questions.vinculos.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            )}
            <Field label="Vínculos" htmlFor="c-bonds" help="Anote as respostas e o que o grupo decidiu.">
              <TextArea id="c-bonds" rows={5} value={bonds} onChange={(e) => setBonds(e.target.value)} />
            </Field>
          </>
        )}

        {current.id === 'revisao' && preview && (
          <>
            <p>
              <strong>{draft.name || 'Sem nome'}</strong> —{' '}
              {[draft.classes[0]?.name, draft.subclass?.name, draft.race?.name, draft.origin?.name].filter(Boolean).join(' • ') || 'nada escolhido ainda'}
            </p>
            <div className={s.statRow}>
              {preview.attributes.map((a) => (
                <div key={a.id} className={s.stat}>
                  <span className={s.statLabel}>{a.abbr}</span>
                  <span className={s.statValue}>{signed(a.total)}</span>
                </div>
              ))}
              {adapter.derivedKeys.map((k) =>
                k.key in preview.derived.values ? (
                  <div key={k.key} className={s.stat}>
                    <span className={s.statLabel}>{k.label}</span>
                    <span className={s.statValue}>{preview.derived.values[k.key]}</span>
                  </div>
                ) : null,
              )}
              {preview.resources.map((r) => (
                <div key={r.id} className={s.stat}>
                  <span className={s.statLabel}>{r.label}</span>
                  <span className={s.statValue}>{r.max}</span>
                </div>
              ))}
            </div>
            <IssueList issues={preview.issues} />
          </>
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
