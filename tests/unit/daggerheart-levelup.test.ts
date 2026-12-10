// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord } from '@/core/characters/types';
import { newCharacter } from '@/core/characters/repository';
import type { ResolvedContent } from '@/core/packages/repository';
import { computeDhSheet } from '@/systems/daggerheart/character';
import { applyDhLevelUp, availableSlots, ATTR_MARKS, cardOptions, MARKS, MULTICLASS, nextSubclassCard, planIssues, tierCardMax, unmarkedAttributes } from '@/systems/daggerheart/levelUp';

// Dados fictícios: mesma forma das regras do pacote, com números de teste.
const content = (id: string, type: string, title: string, extra: Partial<ResolvedContent['data']> = {}): ResolvedContent =>
  ({ uid: `teste:${id}`, entryId: id, type, title, packageId: 'teste', data: { id, type, title, category: 'x', sections: [], ...extra } }) as unknown as ResolvedContent;
const card = (id: string, dominio: string, nivel: number) => content(id, 'carta-dominio', `Carta ${id}`, { mechanics: { fields: { dominio, nivel } } });
const trilha = (id: string, title: string) => ({
  id,
  title,
  content: '*Lema fictício.*',
  sections: [
    { id: `${id}-f`, title: 'Habilidade Fundamental', content: 'Texto fundamental.' },
    { id: `${id}-e`, title: 'Habilidade de Especialização', content: 'Texto de especialização.' },
    { id: `${id}-m`, title: 'Habilidade de Maestria', content: 'Texto de maestria.' },
  ],
});

const rules: SystemRules = {
  system: 'daggerheart',
  formulas: {
    proficiencia: 'if(nivel >= 3, 2, 1)',
    evasao: 'classe.evasao',
    limiarMaior: 'nivel',
    limiarGrave: 'nivel * 2',
    pvMax: 'classe.pv',
    fadigaMax: '4',
    esperancaMax: '5',
    experienciaValor: '3',
    // Patamares fictícios: 1 = nível 1, 2 = níveis 2 e 3, 3 = níveis 4 a 6.
    patamar: 'if(nivel >= 4, 3, if(nivel >= 2, 2, 1))',
    nivelMaximo: '6',
    avancosPorNivel: '2',
  },
  tables: [
    {
      id: 'avancos',
      title: 'Opções de avanço',
      columns: ['Opção', 'Texto', '2º', '3º', '4º', 'Escolhas'],
      rows: [
        ['atributos', 'Dois atributos', '2', '2', '2', '1'],
        ['pv', 'Mais PV', '2', '2', '2', '1'],
        ['pf', 'Mais PF', '1', '1', '1', '1'],
        ['experiencias', 'Experiências', '1', '1', '1', '1'],
        ['carta', 'Carta extra', '1', '1', '1', '1'],
        ['evasao', 'Evasão', '1', '1', '1', '1'],
        ['subclasse', 'Subclasse', '0', '1', '1', '1'],
        ['proficiencia', 'Proficiência', '0', '1', '1', '2'],
        ['multiclasse', 'Multiclasse', '0', '1', '1', '2'],
      ].map((cells) => ({ cells })),
    },
  ],
  resources: [
    { id: 'pv', name: 'PV', max: 'pvMax' },
    { id: 'fadiga', name: 'PF', max: 'fadigaMax' },
  ],
  contents: [
    content('andarilho', 'classe', 'Andarilho', {
      mechanics: { fields: { dominios: ['Bruma', 'Eco'], evasaoInicial: 8, pvIniciais: 4 } },
      sections: [{ id: 'sub', title: 'Subclasses de Andarilho', sections: [trilha('alfa', 'Trilha Alfa')] }],
    }),
    content('vigia', 'classe', 'Vigia', {
      mechanics: { fields: { dominios: ['Eco', 'Pedra'], evasaoInicial: 9, pvIniciais: 5 } },
      sections: [{ id: 'sub', title: 'Subclasses de Vigia', sections: [trilha('posto', 'Posto Alto')] }],
    }),
    card('b1', 'Bruma', 1),
    card('b2', 'Bruma', 2),
    card('e1', 'Eco', 1),
    card('e4', 'Eco', 4),
    card('p1', 'Pedra', 1),
    card('p2', 'Pedra', 2),
    card('p3', 'Pedra', 3),
  ],
  packageIds: ['teste'],
};

function build(patch: Partial<CharacterRecord> = {}): CharacterRecord {
  return {
    ...newCharacter('daggerheart', {
      name: 'Teste',
      level: 1,
      classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 1 }],
      subclass: { uid: 'teste:andarilho', name: 'Trilha Alfa' },
      baseAttributes: { agi: 1, for: 0, acu: 0, ins: 2, pre: 0, con: -1 },
      experiences: [
        { id: 'x1', name: 'Exp Um', value: 3 },
        { id: 'x2', name: 'Exp Dois', value: 3 },
      ],
      abilities: [{ id: 'a1', uid: 'teste:b1', name: 'Carta b1', source: 'Carta de domínio (Bruma)', level: 1 }],
      ...patch,
    }),
    createdAt: '',
    updatedAt: '',
    rev: 0,
  } as CharacterRecord;
}

describe('subir de nível em Daggerheart (dados fictícios)', () => {
  it('nível 2: conquista, dois avanços e carta do nível', () => {
    const c = build();
    const slots = availableSlots(c, rules, 2);
    expect(slots.map((x) => x.option.id)).toEqual(['atributos', 'pv', 'pf', 'experiencias', 'carta', 'evasao']);

    const plan = { picks: [{ tier: 2, option: 'atributos', attrs: ['agi', 'for'] }, { tier: 2, option: 'pv' }], newExperience: 'Exp Nova', card: 'teste:e1' };
    expect(planIssues(c, rules, plan)).toEqual([]);
    const { patch, summary } = applyDhLevelUp(c, rules, plan);
    const after = { ...c, ...patch } as CharacterRecord;

    expect(after.level).toBe(2);
    expect(after.classes[0]!.levels).toBe(2);
    expect(after.attributeBonuses).toMatchObject({ agi: 1, for: 1 });
    expect(after.choices?.[MARKS(2)]).toEqual(['atributos', 'pv']);
    expect(after.choices?.[ATTR_MARKS]).toEqual(['agi', 'for']);
    expect(after.experiences?.at(-1)).toMatchObject({ name: 'Exp Nova', value: 3 });
    expect(after.abilities.map((a) => a.uid)).toEqual(['teste:b1', 'teste:e1']);
    expect(computeDhSheet(after, rules).resources.find((r) => r.id === 'pv')!.max).toBe(5);
    expect(summary).toContain('Subiu para o nível 2');
  });

  it('pede o total certo de marcações, atributos desmarcados e a Experiência da conquista', () => {
    const c = build({ choices: { [ATTR_MARKS]: ['agi', 'for'] }, level: 2, classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 2 }] });
    expect(unmarkedAttributes(c, rules, 3)).toEqual(['acu', 'ins', 'pre', 'con']);
    const issues = planIssues(c, rules, { picks: [{ tier: 2, option: 'atributos', attrs: ['agi', 'ins'] }], card: 'teste:e1' });
    expect(issues).toContain('Escolha opções de avanço que somem 2 marcações (escolhidas: 1).');
    expect(issues).toContain('Escolha dois atributos desmarcados.');
    // Nível 2 sem a Experiência nova.
    expect(planIssues(build(), rules, { picks: [{ tier: 2, option: 'pv' }, { tier: 2, option: 'pf' }], card: 'teste:e1' })).toContain('Dê um nome à Experiência nova da conquista.');
  });

  it('não deixa marcar espaço já usado e libera os atributos no patamar seguinte', () => {
    const c = build({ level: 3, classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 3 }], choices: { [MARKS(2)]: ['pf', 'evasao'], [ATTR_MARKS]: ['agi', 'for'] } });
    const slots = availableSlots(c, rules, 4);
    expect(slots.find((x) => x.tier === 2 && x.option.id === 'pf')!.free).toBe(0);
    expect(slots.find((x) => x.tier === 3 && x.option.id === 'pf')!.free).toBe(1);
    expect(unmarkedAttributes(c, rules, 4)).toHaveLength(6);
    expect(planIssues(c, rules, { picks: [{ tier: 2, option: 'pf' }, { tier: 3, option: 'pv' }], newExperience: 'X', card: 'teste:e1' })[0]).toMatch(/Não há espaço livre/);
  });

  it('proficiência gasta as duas marcações; subclasse dá a próxima carta e corta a multiclasse do patamar', () => {
    const c = build({ level: 4, classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 4 }] });
    expect(planIssues(c, rules, { picks: [{ tier: 3, option: 'proficiencia' }], card: 'teste:e4' })).toEqual([]);
    const prof = applyDhLevelUp(c, rules, { picks: [{ tier: 3, option: 'proficiencia' }], card: 'teste:e4' });
    expect(computeDhSheet({ ...c, ...prof.patch } as CharacterRecord, rules).derived.values.proficiencia).toBe(3);

    expect(nextSubclassCard(c, rules)?.title).toBe('Habilidade de Especialização');
    const sub = applyDhLevelUp(c, rules, { picks: [{ tier: 3, option: 'subclasse' }, { tier: 3, option: 'evasao' }], card: 'teste:e4' });
    const after = { ...c, ...sub.patch } as CharacterRecord;
    expect(after.abilities.some((a) => a.name === 'Trilha Alfa: Habilidade de Especialização')).toBe(true);
    expect(nextSubclassCard(after, rules)?.title).toBe('Habilidade de Maestria');
    expect(availableSlots(after, rules, 6).find((x) => x.tier === 3 && x.option.id === 'multiclasse')!.blocked).toMatch(/cortada/);
  });

  it('multiclasse: domínio novo com cartas até a metade do nível (arredondada para cima)', () => {
    const c = build({ level: 4, classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 4 }] });
    const plan = { picks: [{ tier: 3, option: 'multiclasse', mcClass: 'teste:vigia', mcDomain: 'Pedra', mcSubclass: 'Posto Alto' }], card: 'teste:p3' };
    expect(cardOptions(c, rules, 5, 'Pedra').map((x) => x.uid)).toEqual(['teste:b2', 'teste:e1', 'teste:e4', 'teste:p1', 'teste:p2', 'teste:p3']);
    expect(planIssues(c, rules, plan)).toEqual([]);
    const after = { ...c, ...applyDhLevelUp(c, rules, plan).patch } as CharacterRecord;
    expect(after.choices?.[MULTICLASS]).toEqual(['teste:vigia', 'Pedra', 'Posto Alto']);
    expect(after.classes).toHaveLength(1);
    expect(availableSlots(after, rules, 6).filter((x) => x.option.id === 'multiclasse').every((x) => x.blocked)).toBe(true);
  });

  it('carta extra de um patamar anterior vai só até o último nível dele', () => {
    const c = build({ level: 4, classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 4 }] });
    expect(tierCardMax(rules, 2, 5)).toBe(3);
    expect(tierCardMax(rules, 3, 5)).toBe(5);
    const issues = planIssues(c, rules, { picks: [{ tier: 2, option: 'carta', card: 'teste:e4' }, { tier: 3, option: 'pv' }], card: 'teste:b2' });
    expect(issues).toContain('A carta extra do 2º patamar vai até o nível 3.');
  });

  it('troca de carta e nível máximo', () => {
    const c = build();
    const plan = { picks: [{ tier: 2, option: 'pv' }, { tier: 2, option: 'pf' }], newExperience: 'Nova', card: 'teste:b2', swapFrom: 'a1', swapTo: 'teste:e1' };
    const after = { ...c, ...applyDhLevelUp(c, rules, plan).patch } as CharacterRecord;
    expect(after.abilities.map((a) => a.uid)).toEqual(['teste:e1', 'teste:b2']);
    const top = build({ level: 6, classes: [{ uid: 'teste:andarilho', name: 'Andarilho', levels: 6 }] });
    expect(planIssues(top, rules, { picks: [], card: '' })[0]).toBe('O nível máximo é 6.');
  });
});
