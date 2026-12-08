/**
 * Criador de personagem de Daggerheart, seguindo os passos de "Criação de
 * Personagem": classe e subclasse, ancestralidade, comunidade, atributos,
 * equipamento inicial, Experiências e cartas de domínio. Números (distribuição de
 * atributos, Esperança inicial, valor das Experiências) vêm do pacote.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { newCharacter, saveCharacter } from '@/core/characters/repository';
import { contentsOfType, findContent, type SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord } from '@/core/characters/types';
import { notify } from '@/core/notifications/notify';
import type { SystemAdapter } from '@/systems/types';
import { attributeArray, classDomains, DH_ATTRS, subclassesOf } from '@/systems/daggerheart/character';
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
  { id: 'conceito', label: 'Conceito' },
  { id: 'classe', label: 'Classe' },
  { id: 'ancestralidade', label: 'Ancestralidade' },
  { id: 'comunidade', label: 'Comunidade' },
  { id: 'atributos', label: 'Atributos' },
  { id: 'equipamento', label: 'Equipamento' },
  { id: 'experiencias', label: 'Experiências' },
  { id: 'cartas', label: 'Cartas de domínio' },
  { id: 'revisao', label: 'Revisão' },
] as const;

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
  const [cards, setCards] = useState<{ name: string; domain: string }[]>([
    { name: '', domain: '' },
    { name: '', domain: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const preview = useComputedSheet(draft as CharacterRecord, rules);
  const equipment = useMemo(() => dhEquipment(rules), [rules]);

  const classes = contentsOfType(rules, 'classe');
  const ancestries = contentsOfType(rules, 'ancestralidade');
  const communities = contentsOfType(rules, 'comunidade');
  const classRc = findContent(rules, draft.classes[0]?.uid);
  const subclasses = subclassesOf(classRc?.data);
  const domains = classDomains(classRc?.data);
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

  const finish = async () => {
    if (!draft.name.trim()) {
      notify.warning('Dê um nome ao personagem antes de criar.');
      setStep(0);
      return;
    }
    setSaving(true);
    try {
      const abilities = [...draft.abilities];
      for (const cd of cards) if (cd.name.trim()) abilities.push({ id: createId(), name: cd.name.trim(), source: `Carta de domínio${cd.domain ? ` (${cd.domain})` : ''}`, level: 1 });
      const hope = Number(rules.formulas.esperancaInicial);
      const resources = Number.isFinite(hope) ? { ...draft.resources, esperanca: { current: hope, temp: 0 } } : draft.resources;
      const rec = await saveCharacter({ ...draft, name: draft.name.trim(), abilities, resources, experiences: experiences.filter((x) => x.name.trim()) }, `Personagem "${draft.name.trim()}" criado`, 'criar');
      notify.success('Personagem criado.');
      navigate(`/personagens/${rec.id}`);
    } catch (e) {
      notify.error('Não foi possível salvar o personagem.', (e as Error).message);
      setSaving(false);
    }
  };

  const current = STEPS[step]!;
  const used = DH_ATTRS.map((a) => draft.baseAttributes[a.id] ?? 0);
  const remaining = arr ? [...arr] : null;
  if (remaining) for (const v of used) { const i = remaining.indexOf(v); if (i >= 0) remaining.splice(i, 1); }

  return (
    <>
      <PageHeader
        eyebrow={`Novo personagem • ${adapter.name}`}
        title={draft.name || 'Criador de personagem'}
        subtitle="Siga as etapas na ordem que preferir. Escolhas fora das regras são permitidas, mas ficam sinalizadas na revisão."
        actions={<ButtonLink to="/personagens">Cancelar</ButtonLink>}
      />
      {rules.packageIds.length === 0 && (
        <Card className={s.notice}>
          <strong>Nenhum pacote ativo para {adapter.name}.</strong> Sem pacote não há classes nem fórmulas: instale ou ative um pacote no Armário.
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
            <Field label="Conceito" htmlFor="c-concept" help="Uma frase sobre quem é o personagem.">
              <TextArea id="c-concept" rows={2} value={draft.concept ?? ''} onChange={(e) => set({ concept: e.target.value })} />
            </Field>
          </div>
        )}

        {current.id === 'classe' && (
          <div className={s.split}>
            <ContentList contents={classes} selected={draft.classes[0]?.uid} label="Buscar classes" onSelect={(rc) => set({ classes: [{ ...refOf(rc), levels: 1 }], subclass: undefined })} />
            <div>
              {classRc ? (
                <>
                  <h3 className={s.subTitle}>{classRc.title}</h3>
                  <p className={uiStyles.muted}>
                    Domínios: {domains.join(' e ') || '—'} • Evasão inicial {String(classRc.data.mechanics?.fields?.evasaoInicial ?? '—')} • PV iniciais {String(classRc.data.mechanics?.fields?.pvIniciais ?? '—')}
                  </p>
                  <Field label="Subclasse" htmlFor="c-sub">
                    <Select id="c-sub" value={draft.subclass?.name ?? ''} onChange={(e) => set({ subclass: e.target.value ? { uid: classRc.uid, name: e.target.value } : undefined })}>
                      <option value="">—</option>
                      {subclasses.map((x) => (
                        <option key={x} value={x}>
                          {x}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {classRc.data.summary && <Markdown source={classRc.data.summary} />}
                </>
              ) : (
                <p className={uiStyles.muted}>Escolha uma classe.</p>
              )}
            </div>
          </div>
        )}

        {current.id === 'ancestralidade' && (
          <ContentList contents={ancestries} selected={draft.race?.uid} label="Buscar ancestralidades" onSelect={(rc) => set({ race: refOf(rc) })} />
        )}

        {current.id === 'comunidade' && (
          <ContentList contents={communities} selected={draft.origin?.uid} label="Buscar comunidades" onSelect={(rc) => set({ origin: refOf(rc) })} />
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
            <div className={s.formGrid}>
              {DH_ATTRS.map((a) => (
                <Field key={a.id} label={a.label} htmlFor={`c-attr-${a.id}`}>
                  {arr ? (
                    <Select
                      id={`c-attr-${a.id}`}
                      value={draft.baseAttributes[a.id] ?? 0}
                      onChange={(e) => set({ attributeMethod: 'pontos', baseAttributes: { ...draft.baseAttributes, [a.id]: Number(e.target.value) } })}
                    >
                      {[...new Set(arr)].sort((x, y) => y - x).map((v) => (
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
            {classRc?.data.mechanics?.fields?.itensDeClasse && (
              <p className={uiStyles.muted}>Itens de classe: {String(classRc.data.mechanics.fields.itensDeClasse)} (adicione na ficha, se quiser).</p>
            )}
          </div>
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
              Escolha duas cartas de nível 1 dos domínios da classe{domains.length ? ` (${domains.join(' e ')})` : ''}. As cartas ainda não estão transcritas no pacote: anote o nome de cada uma.
            </p>
            <div className={s.formGrid}>
              {cards.map((cd, i) => (
                <div key={i} className={uiStyles.row}>
                  <Field label={`Carta ${i + 1}`} htmlFor={`c-card-${i}`}>
                    <TextInput id={`c-card-${i}`} value={cd.name} onChange={(e) => setCards(cards.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  </Field>
                  <Field label="Domínio" htmlFor={`c-card-d-${i}`}>
                    <Select id={`c-card-d-${i}`} value={cd.domain} onChange={(e) => setCards(cards.map((x, j) => (j === i ? { ...x, domain: e.target.value } : x)))}>
                      <option value="">—</option>
                      {domains.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              ))}
            </div>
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
