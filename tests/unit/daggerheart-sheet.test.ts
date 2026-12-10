// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord } from '@/core/characters/types';
import { newCharacter } from '@/core/characters/repository';
import type { ResolvedContent } from '@/core/packages/repository';
import { ancestryFeatures, attributeArray, classItemOptions, classQuestions, computeDhSheet, domainCards, subclassDetails, subclassesOf } from '@/systems/daggerheart/character';
import { abilityBonus, dhEquipment, itemFromEquipment, parseMarkdownTable } from '@/systems/daggerheart/equipment';

// Dados fictícios: as fórmulas têm o mesmo formato das do pacote, com números de teste.
const content = (id: string, type: string, title: string, extra: Partial<ResolvedContent['data']> = {}): ResolvedContent =>
  ({ uid: `teste:${id}`, entryId: id, type, title, packageId: 'teste', data: { id, type, title, category: 'x', sections: [], ...extra } }) as unknown as ResolvedContent;

const rules: SystemRules = {
  system: 'daggerheart',
  formulas: {
    proficiencia: 'if(nivel >= 3, 2, 1)',
    evasao: 'classe.evasao + equipamento.evasao',
    limiarMaior: 'equipamento.limiarMaior + nivel',
    limiarGrave: 'equipamento.limiarGrave + nivel',
    pvMax: 'classe.pv',
    pvLimite: '9',
    fadigaMax: '4',
    esperancaMax: '5',
    armaduraMax: 'equipamento.armadura',
    experienciaValor: '3',
  },
  tables: [{ id: 'distribuicao-atributos', title: 'Distribuição', columns: ['Modificador'], rows: ['+3', '0', '0', '0', '0', '-3'].map((v) => ({ cells: [v] })) }],
  resources: [
    { id: 'pv', name: 'PV', max: 'pvMax' },
    { id: 'fadiga', name: 'PF', max: 'fadigaMax' },
    { id: 'esperanca', name: 'Esperança', max: 'esperancaMax' },
    { id: 'armadura', name: 'PA', max: 'armaduraMax' },
  ],
  contents: [
    content('andarilho', 'classe', 'Andarilho de Teste', {
      mechanics: { fields: { dominios: ['Bruma', 'Eco'], evasaoInicial: 8, pvIniciais: 4 } },
      sections: [{ id: 'sub', title: 'Subclasses de Andarilho', sections: [{ id: 'a', title: 'Trilha Alfa' }, { id: 'b', title: 'Trilha Beta' }] }],
    }),
    content('armas-principais', 'regra', 'Armas de teste', {
      sections: [
        {
          id: 'p1',
          title: '1º Patamar (Nível 1)',
          content: '| Nome | Atributo | Alcance | Dano | Empunhadura | Habilidade |\n|---|---|---|---|---|---|\n| Bastão de teste | Instinto | Corpo a corpo | d6+1 fís | Duas mãos | — |',
        },
        { id: 'p2', title: '2º Patamar (Níveis 2 a 4)', content: '| Nome | Atributo | Alcance | Dano | Empunhadura | Habilidade |\n|---|---|---|---|---|---|\n| Bastão melhor | Instinto | Corpo a corpo | d6+3 fís | Duas mãos | — |' },
      ],
    }),
    content('armaduras', 'regra', 'Armaduras de teste', {
      sections: [{ id: 'p1', title: '1º Patamar (Nível 1)', content: '| Nome | Limiares Base | Armadura Base | Habilidade |\n|---|---|---|---|\n| Couraça de teste | 4 / 9 | 2 | Leve: +1 em Evasão; –1 em Força |' }],
    }),
  ],
  packageIds: ['teste'],
};

function build(patch: Partial<CharacterRecord> = {}): CharacterRecord {
  const eq = dhEquipment(rules);
  return {
    ...newCharacter('daggerheart', {
      name: 'Teste',
      classes: [{ uid: 'teste:andarilho', name: 'Andarilho de Teste', levels: 1 }],
      subclass: { uid: 'teste:andarilho', name: 'Trilha Alfa' },
      race: { uid: 'x', name: 'Ancestral' },
      origin: { uid: 'y', name: 'Comunidade' },
      baseAttributes: { agi: 0, for: 0, acu: 0, ins: 3, pre: 0, con: -3 },
      attributeMethod: 'pontos',
      inventory: eq.filter((e) => e.tier === 1).map(itemFromEquipment),
      ...patch,
    }),
    createdAt: '',
    updatedAt: '',
    rev: 0,
  } as CharacterRecord;
}

describe('fichas de Daggerheart (dados fictícios)', () => {
  it('lê tabelas de equipamento por patamar', () => {
    const eq = dhEquipment(rules);
    expect(eq.map((e) => [e.name, e.tier, e.kind])).toEqual([
      ['Bastão de teste', 1, 'arma'],
      ['Bastão melhor', 2, 'arma'],
      ['Couraça de teste', 1, 'armadura'],
    ]);
    expect(eq[2]!.fields).toMatchObject({ limiares: '4 / 9', pontuacaoArmadura: 2 });
    expect(parseMarkdownTable('| A |\n|---|\n| 1 |')).toEqual({ header: ['A'], rows: [['1']] });
    expect(abilityBonus('Barreira: +2 Pontos de Armadura; –1 na Evasão', 'evasao')).toBe(-1);
    expect(abilityBonus('Barreira: +2 Pontos de Armadura; –1 na Evasão', 'armadura')).toBe(2);
  });

  it('calcula a ficha a partir das fórmulas, da classe e do equipamento', () => {
    const sheet = computeDhSheet(build(), rules);
    const v = sheet.derived.values;
    expect(v.evasao).toBe(9); // 8 + 1 da armadura
    expect(v.limiarMaior).toBe(5);
    expect(v.limiarGrave).toBe(10);
    expect(v.proficiencia).toBe(1);
    expect(sheet.attributes.find((a) => a.id === 'for')!.total).toBe(-1);
    expect(Object.fromEntries(sheet.resources.map((r) => [r.id, r.max]))).toEqual({ pv: 4, fadiga: 4, esperanca: 5, armadura: 2 });
    expect(sheet.attacks).toEqual([expect.objectContaining({ name: 'Bastão de teste', attack: 3, damage: '1d6+1', damageType: 'fís' })]);
    expect(sheet.issues).toEqual([]);
    expect(subclassesOf(rules.contents[0]!.data)).toEqual(['Trilha Alfa', 'Trilha Beta']);
    expect(attributeArray(rules)).toEqual([3, 0, 0, 0, 0, -3]);
  });

  it('ancestryFeatures lê as duas habilidades na ordem do livro', () => {
    const entry = { ...rules.contents[0]!.data, sections: [{ id: 'h', title: 'Habilidades de Ancestralidade', content: '**Primeira:** um.\n\n**Segunda:** dois.\n\nContinuação.' }] };
    expect(ancestryFeatures(entry)).toEqual([
      { name: 'Primeira', text: 'um.' },
      { name: 'Segunda', text: 'dois.\n\nContinuação.' },
    ]);
  });

  it('subclassDetails separa as habilidades fundamentais das que chegam com os níveis', () => {
    const entry = {
      ...rules.contents[0]!.data,
      sections: [
        {
          id: 'sub',
          title: 'Subclasses de Andarilho',
          sections: [
            {
              id: 'a',
              title: 'Trilha Alfa',
              content: '*Lema de teste.*',
              sections: [
                { id: 'f', title: 'Habilidades Fundamentais', content: '**Passo Leve:** texto fictício.' },
                { id: 'e', title: 'Habilidade de Especialização', content: 'Outro texto.' },
                { id: 'm', title: 'Habilidade de Maestria', content: 'Mais um.' },
              ],
            },
          ],
        },
      ],
    };
    const [alfa] = subclassDetails(entry);
    expect(alfa!.name).toBe('Trilha Alfa');
    expect(alfa!.intro).toBe('*Lema de teste.*');
    expect(alfa!.foundation.map((x) => x.title)).toEqual(['Habilidades Fundamentais']);
    expect(alfa!.later.map((x) => x.title)).toEqual(['Habilidade de Especialização', 'Habilidade de Maestria']);
  });

  it('nível muda Proficiência, limiares e dados de dano; sinaliza erros', () => {
    const sheet = computeDhSheet(build({ classes: [{ uid: 'teste:andarilho', name: 'Andarilho de Teste', levels: 3 }] }), rules);
    expect(sheet.derived.values.proficiencia).toBe(2);
    expect(sheet.derived.values.limiarMaior).toBe(7);
    expect(sheet.attacks[0]!.damage).toBe('2d6+1');
    const bad = computeDhSheet(build({ baseAttributes: { agi: 3, for: 3 }, inventory: [], modifiers: [{ id: 'm', target: 'pvMax', op: 'add', value: '6', source: 'teste' }] }), rules);
    expect(bad.issues.map((i) => i.id).sort()).toEqual(['distribuicao-atributos', 'pv-limite', 'sem-armadura']);
    expect(bad.state).toBe('invalid');
  });
});

describe('criação de personagem de Daggerheart (dados fictícios)', () => {
  it('lê perguntas de origem e de vínculo da classe', () => {
    const cls = content('c', 'classe', 'Classe Teste', {
      sections: [
        { id: 'a', title: 'A', content: 'Texto.', sections: [{ id: 'b', title: 'B', content: '> **Perguntas de Origem**\n>\n> Responda.\n> - Pergunta inventada um?\n> - Pergunta inventada dois?\n\n> **Vínculos**\n>\n> Pergunte.\n> - Vínculo inventado?' }] },
      ],
      mechanics: { fields: { itensDeClasse: 'Um pião ou uma pena azul' } },
    });
    expect(classQuestions(cls.data)).toEqual({ origem: ['Pergunta inventada um?', 'Pergunta inventada dois?'], vinculos: ['Vínculo inventado?'] });
    expect(classItemOptions(cls.data)).toEqual(['Um pião', 'uma pena azul']);
  });

  it('lista as cartas dos domínios da classe até o nível', () => {
    const card = (id: string, dominio: string, nivel: number) => content(id, 'carta-dominio', id, { mechanics: { fields: { dominio, nivel } } });
    const all = [card('a', 'Névoa', 1), card('b', 'Névoa', 2), card('c', 'Brasa', 1), card('d', 'Pedra', 1), content('e', 'classe', 'e')];
    expect(domainCards(all, ['Névoa', 'Brasa'], 1).map((c) => c.title)).toEqual(['a', 'c']);
  });
});

describe('tabelas de armas (dados fictícios)', () => {
  it('lê duas tabelas no mesmo texto e herda o patamar do título de cima', () => {
    const tabela = (nome: string) => `| Nome | Atributo | Alcance | Dano | Empunhadura | Habilidade |\n|---|---|---|---|---|---|\n| ${nome} | Força | Corpo a corpo | d8 fís | Uma mão | — |`;
    const armas = content('armas-principais', 'regra', 'Armas Principais', {
      sections: [{ id: 'p1', title: '1º Patamar (Nível 1)', content: '', sections: [{ id: 'f', title: 'Armas Físicas', content: `${tabela('Pá de teste')}\n\n**Armas Mágicas**\n\n${tabela('Vara de teste')}` }] }],
    });
    const eq = dhEquipment({ ...rules, contents: [armas] });
    expect(eq.map((e) => [e.name, e.tier, e.group])).toEqual([
      ['Pá de teste', 1, 'principal'],
      ['Vara de teste', 1, 'principal'],
    ]);
  });
});
