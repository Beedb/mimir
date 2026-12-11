// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SystemRules } from '@/core/characters/systemRules';
import type { CharacterRecord } from '@/core/characters/types';
import { newCharacter } from '@/core/characters/repository';
import type { ResolvedContent } from '@/core/packages/repository';
import { computeDhSheet, spellcastAttribute } from '@/systems/daggerheart/character';
import { cardChoiceKey, domainKey, PERMANENT, RESERVE } from '@/systems/daggerheart/cards';
import { applyDhLevelUp } from '@/systems/daggerheart/levelUp';
// @ts-expect-error módulo do gerador (JavaScript)
import { cardCosts, cardPerRest } from '../../scripts/lib/dh-cartas.mjs';

// Cartas fictícias com o mesmo formato das do pacote.
const card = (id: string, title: string, dominio: string, fields: Record<string, unknown> = {}, modifiers?: unknown[]): ResolvedContent =>
  ({
    uid: `teste:${id}`,
    entryId: id,
    type: 'carta-dominio',
    title,
    packageId: 'teste',
    data: { id, type: 'carta-dominio', title, category: 'x', sections: [], mechanics: { fields: { dominio, nivel: 1, tipoCarta: 'Talento', custoRecordar: 2, ...fields }, ...(modifiers ? { modifiers } : {}) } },
  }) as unknown as ResolvedContent;
const add = (target: string, value: number, condition?: string) => ({ target, op: 'add', value: String(value), ...(condition ? { condition } : {}) });

const rules: SystemRules = {
  system: 'daggerheart',
  packageIds: ['teste'],
  formulas: { proficiencia: '1', evasao: '7', limiarMaior: 'nivel', limiarGrave: 'nivel', pvMax: '5', fadigaMax: '4', esperancaMax: '5', armaduraMax: '0' },
  tables: [],
  resources: [
    { id: 'pv', name: 'PV', max: 'pvMax' },
    { id: 'fadiga', name: 'PF', max: 'fadigaMax' },
    { id: 'esperanca', name: 'Esperança', max: 'esperancaMax' },
  ],
  contents: [
    card('bruma-1', 'Bruma Um', 'Bruma de Ensaio', { custos: ['esperanca|1'], porDescanso: 'descanso' }),
    card('bruma-2', 'Bruma Dois', 'Bruma de Ensaio'),
    card('bruma-3', 'Bruma Três', 'Bruma de Ensaio'),
    card('dom-bruma', 'Dom da Bruma', 'Bruma de Ensaio', {}, [add('limiarGrave', 3, 'dominio.bruma_de_ensaio >= 4'), add('atributos.agi', 1, 'dominio.bruma_de_ensaio >= 4')]),
    card('fervor', 'Fervor de Ensaio', 'Eco', { situacoes: ['fervor|Em Fervor'] }, [add('dano', 5, 'situacao.fervor > 0')]),
    card('escolha', 'Vigor de Ensaio', 'Eco', { permanente: true, reservaPermanente: true, escolhasQtd: 2, escolhas: ['pf|1 PF', 'pv|1 PV', 'lim|+2 limiares'] }, [
      add('fadigaMax', 1, 'escolha.pf > 0'),
      add('pvMax', 1, 'escolha.pv > 0'),
      add('limiarMaior', 2, 'escolha.lim > 0'),
    ]),
    card('fora', 'Fama de Ensaio', 'Eco', { foraDoLimite: true }),
  ],
};

const ab = (uid: string, id = uid) => ({ id, uid: `teste:${uid}`, name: uid });
const base = (patch: Partial<CharacterRecord> = {}): CharacterRecord =>
  ({ ...newCharacter('daggerheart', { name: 'Herói de Teste' }), id: 'c1', createdAt: '', updatedAt: '', ...patch }) as CharacterRecord;

describe('Cartas de domínio na ficha', () => {
  it('conta a mão, aplica o Dom com 4 cartas do domínio e avisa acima de 5', () => {
    const three = computeDhSheet(base({ abilities: [ab('bruma-1'), ab('bruma-2'), ab('dom-bruma')] }), rules);
    expect(three.domainCards?.hand).toBe(3);
    expect(three.derived.values.limiarGrave).toBe(1);
    expect(three.domainCards?.cards.find((x) => x.name === 'Dom da Bruma')?.effects[0]).toMatchObject({ label: '+3 limiar grave', active: false, hint: '3/4 cartas do domínio na mão' });

    const four = computeDhSheet(base({ abilities: [ab('bruma-1'), ab('bruma-2'), ab('bruma-3'), ab('dom-bruma')] }), rules);
    expect(four.derived.values.limiarGrave).toBe(4);
    expect(four.attributes.find((a) => a.id === 'agi')!.total).toBe(1);

    // Uma carta na reserva: o domínio volta a ter 3 na mão.
    const reserved = computeDhSheet(base({ abilities: [ab('bruma-1'), ab('bruma-2'), ab('bruma-3'), ab('dom-bruma')], choices: { [RESERVE]: ['bruma-3'] } }), rules);
    expect(reserved.domainCards?.hand).toBe(3);
    expect(reserved.derived.values.limiarGrave).toBe(1);

    const six = computeDhSheet(base({ abilities: [ab('bruma-1'), ab('bruma-2'), ab('bruma-3'), ab('dom-bruma'), ab('fervor'), ab('bruma-1', 'b1-copia'), ab('fora')] }), rules);
    expect(six.domainCards?.hand).toBe(6);
    expect(six.issues.some((i) => i.id === 'mao-cheia')).toBe(true);
  });

  it('liga a situação da carta e soma no dano das armas', () => {
    const off = computeDhSheet(base({ abilities: [ab('fervor')] }), rules);
    expect(off.situations?.map((x) => x.key)).toEqual(['fervor']);
    const on = computeDhSheet(
      base({ abilities: [ab('fervor')], situations: { fervor: 1 }, inventory: [{ id: 'arma', name: 'Arma de Teste', kind: 'arma', equipped: true, qty: 1, slots: 1, fields: { atributo: 'Agilidade', dano: 'd8+1 fís' } }] as unknown as CharacterRecord['inventory'] }),
      rules,
    );
    expect(on.attacks[0]!.damage).toBe('1d8+6');
  });

  it('aplica as escolhas da carta mesmo na reserva permanente e avisa enquanto faltam', () => {
    const none = computeDhSheet(base({ abilities: [ab('escolha')] }), rules);
    expect(none.issues.some((i) => i.id === 'carta-escolhas:escolha')).toBe(true);
    const chosen = computeDhSheet(base({ abilities: [ab('escolha')], choices: { [cardChoiceKey('escolha')]: ['pf', 'lim'], [PERMANENT]: ['escolha'] } }), rules);
    expect(chosen.derived.values.fadigaMax).toBe(5);
    expect(chosen.derived.values.pvMax).toBe(5);
    expect(chosen.derived.values.limiarMaior).toBe(3);
    expect(chosen.domainCards?.cards[0]).toMatchObject({ inHand: false, permanentReserve: true });
    expect(chosen.issues.some((i) => i.id.startsWith('carta-escolhas'))).toBe(false);
  });

  it('lê custos e "uma vez por descanso" do texto, sem contar o que o alvo marca', () => {
    expect(cardCosts('Gaste 2 Pontos de Esperança e marque 1 PF. O alvo deve marcar 3 Pontos de Fadiga.')).toEqual(['esperanca|2', 'fadiga|1']);
    expect(cardCosts('Força o alvo a marcar 2 Pontos de Fadiga.')).toEqual([]);
    expect(cardPerRest('Uma vez por descanso longo, você pode…')).toBe('descanso longo');
    expect(domainKey('Meia-noite')).toBe('meia_noite');
  });

  it('lê o atributo de conjuração do texto da subclasse', () => {
    const entry = { id: 'x', type: 'classe', title: 'X', category: 'x', sections: [{ id: 's', title: 'Subclasses de X', sections: [{ id: 'a', title: 'Trilha de Ensaio', content: '*Lema.*\n\n- **Atributo de conjuração:** Instinto' }] }] };
    expect(spellcastAttribute(entry as never, 'Trilha de Ensaio')).toBe('ins');
    expect(spellcastAttribute(entry as never, 'Outra')).toBeUndefined();
  });

  it('subir de nível com a mão cheia manda a carta nova para a reserva', () => {
    const c = base({ level: 1, classes: [{ uid: 'teste:classe', name: 'Classe', levels: 1 }], abilities: ['bruma-1', 'bruma-2', 'bruma-3', 'dom-bruma', 'fervor'].map((x) => ab(x)) });
    const { patch, summary } = applyDhLevelUp(c, rules, { picks: [], card: 'teste:escolha' } as never);
    const added = patch.abilities!.find((a) => a.uid === 'teste:escolha')!;
    expect(patch.choices?.[RESERVE]).toContain(added.id);
    expect(summary).toContain('na reserva');
  });
});
