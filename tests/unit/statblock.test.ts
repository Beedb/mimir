// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs de script, sem tipos
import { parseStatblock } from '../../scripts/lib/daggerheart-statblock.mjs';

describe('fichas de Daggerheart no formato do modelo (dados fictícios)', () => {
  it('lê adversário', () => {
    const md = [
      '*Patamar 2 Brutamontes*',
      'Uma criatura inventada para teste.',
      '**Motivações e táticas:** Esmagar, rugir',
      '**Dificuldade:** 14 | **Limiares:** 10/20 | **PV:** 7 | **Fadiga:** 4',
      '**Ataque:** +3 | **Clava de teste:** Corpo a corpo | 2d8+3 fís',
      '**Experiência:** Intimidar +2',
    ].join('\n');
    expect(parseStatblock(md)).toEqual({
      kind: 'adversario',
      fields: {
        patamar: '2',
        tipoAdversario: 'Brutamontes',
        motivacoes: 'Esmagar, rugir',
        dificuldade: 14,
        limiares: '10/20',
        pv: 7,
        fadiga: 4,
        ataque: '+3',
        ataquePadrao: 'Clava de teste: Corpo a corpo | 2d8+3 fís',
        experiencias: 'Intimidar +2',
      },
    });
  });

  it('lê ambiente e ignora texto sem patamar', () => {
    const md = ['_Patamar 1 Exploração_', '**Impulsos:** Perder viajantes', '**Dificuldade:** 11', '**Adversários potenciais:** Lobos de teste'].join('\n');
    expect(parseStatblock(md)).toEqual({ kind: 'ambiente', fields: { patamar: '1', tipoAmbiente: 'Exploração', impulsos: 'Perder viajantes', dificuldade: 11, adversariosPotenciais: 'Lobos de teste' } });
    expect(parseStatblock('Texto comum.\n**Dificuldade:** 12')).toBeNull();
  });
});
