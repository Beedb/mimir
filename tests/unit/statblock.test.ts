// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo .mjs de script, sem tipos
import { parseCalloutSheets, parseStatblock } from '../../scripts/lib/daggerheart-statblock.mjs';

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

describe('fichas em callout do cofre (dados fictícios)', () => {
  it('lê adversário, ambiente com Características e colosso com segmentos', () => {
    const md = [
      'Texto antes.',
      '',
      '> [!note] Lebre de Teste',
      '> *Horda (1º patamar) (2/PV)*',
      '> *Um bando inventado.*',
      '> **Motivações e táticas:** Correr, roer',
      '> **Dificuldade:** 11 | **Limiares:** 3/6 | 4 PV | 2 PF',
      '> **ATQ:** +1 | **Dentes:** corpo a corpo | 1d4 fís',
      '>',
      '> **Habilidades**',
      '> **Enxame (passiva):** texto inventado.',
      '',
      '> [!note] Campo de Teste',
      '> *Exploração (2º patamar)*',
      '> **Impulsos:** Ventar',
      '> **Dificuldade:** especial (veja abaixo)',
      '> **Adversários:** Lebre de Teste',
      '>',
      '> **Características**',
      '> **Vento (ação):** texto inventado.',
      '',
      '> [!note] Gigante Fictício',
      '> *Colosso (3º patamar)*',
      '> Descrição inventada.',
      '',
      '> [!note] Gigante (Cabeça)',
      '> **Dificuldade:** 15',
      '',
      'Texto depois.',
    ].join('\n');
    const { sheets, rest } = parseCalloutSheets(md);
    expect(rest.filter(Boolean)).toEqual(['Texto antes.', 'Texto depois.']);
    expect(sheets.map((s: { name: string; kind: string }) => [s.name, s.kind])).toEqual([
      ['Lebre de Teste', 'adversario'],
      ['Campo de Teste', 'ambiente'],
      ['Gigante Fictício', 'adversario'],
    ]);
    expect(sheets[0].fields).toEqual({
      patamar: '1',
      tipoAdversario: 'Horda (2/PV)',
      motivacoes: 'Correr, roer',
      dificuldade: 11,
      limiares: '3/6',
      pv: 4,
      fadiga: 2,
      ataque: '+1',
      ataquePadrao: 'Dentes: corpo a corpo | 1d4 fís',
    });
    expect(sheets[0].abilities).toBe('**Enxame (passiva):** texto inventado.');
    expect(sheets[1].fields).toEqual({
      patamar: '2',
      tipoAmbiente: 'Exploração',
      impulsos: 'Ventar',
      adversariosPotenciais: 'Lebre de Teste',
    });
    expect(sheets[1].description).toBe('**Dificuldade:** especial (veja abaixo)');
    expect(sheets[1].abilitiesTitle).toBe('Características');
    expect(sheets[2].parts).toEqual([{ name: 'Gigante (Cabeça)', content: '**Dificuldade:** 15' }]);
  });
});
