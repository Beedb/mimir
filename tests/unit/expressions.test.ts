import { describe, expect, it } from 'vitest';
import {
  evaluate,
  evaluateNumber,
  evaluateBoolean,
  fixedRoller,
  seededRoller,
  validateExpression,
  collectVariables,
  parseExpression,
  rollFormula,
} from '@/core/rules-engine';

describe('linguagem de expressões', () => {
  it('aritmética e precedência', () => {
    expect(evaluateNumber('1 + 2 * 3')).toBe(7);
    expect(evaluateNumber('(1 + 2) * 3')).toBe(9);
    expect(evaluateNumber('-2 + 5')).toBe(3);
    expect(evaluateNumber('7 % 4')).toBe(3);
    expect(evaluateNumber('10 / 4')).toBe(2.5);
  });

  it('variáveis por caminho e acentos', () => {
    const ctx = { atributos: { des: 3 }, nível: 5 };
    expect(evaluateNumber('10 + atributos.des', ctx)).toBe(13);
    expect(evaluateNumber('nível * 2', ctx)).toBe(10);
  });

  it('funções permitidas', () => {
    expect(evaluateNumber('floor(nivel / 2)', { nivel: 7 })).toBe(3);
    expect(evaluateNumber('max(1, 5, 3)')).toBe(5);
    expect(evaluateNumber('clamp(15, 0, 10)')).toBe(10);
    expect(evaluateNumber('if(nivel >= 5, 2, 1)', { nivel: 5 })).toBe(2);
    expect(evaluateBoolean('has(talentos.x)', { talentos: { x: true } })).toBe(true);
    expect(evaluateBoolean('has(talentos.y)', { talentos: {} })).toBe(false);
  });

  it('lógica com palavras em português', () => {
    expect(evaluateBoolean('nivel >= 2 e for > 1', { nivel: 3, for: 2 })).toBe(true);
    expect(evaluateBoolean('nivel >= 5 ou for > 1', { nivel: 3, for: 2 })).toBe(true);
    expect(evaluateBoolean('não (nivel > 1)', { nivel: 3 })).toBe(false);
    expect(evaluateBoolean('classe == "guerreiro"', { classe: 'guerreiro' })).toBe(true);
  });

  it('dados com rolador', () => {
    const r = evaluate('2d6 + 3', {}, { roller: fixedRoller([4, 5]) });
    expect(r.value).toBe(12);
    expect(r.dice[0]!.rolls).toEqual([4, 5]);
    const k = evaluate('4d6kh3', {}, { roller: fixedRoller([1, 6, 3, 5]) });
    expect(k.value).toBe(14);
    const d20 = evaluate('d20', {}, { roller: fixedRoller([17]) });
    expect(d20.value).toBe(17);
    expect(evaluateNumber('dice(nivel, 6)', { nivel: 2 }, { roller: fixedRoller([2, 3]) })).toBe(5);
  });

  it('rolagem sem rolador falha', () => {
    expect(() => evaluate('1d20')).toThrow(/rolador/);
  });

  it('rolador com semente é reprodutível', () => {
    const a = rollFormula('10d20', { roller: seededRoller(42) });
    const b = rollFormula('10d20', { roller: seededRoller(42) });
    expect(a.total).toBe(b.total);
    expect(a.dice[0]!.rolls.every((v) => v >= 1 && v <= 20)).toBe(true);
  });

  it('bloqueia código arbitrário', () => {
    expect(validateExpression('alert(1)')).toMatch(/não permitida/);
    expect(validateExpression('constructor.constructor("x")')).not.toBeNull();
    expect(validateExpression('a.__proto__')).toMatch(/proibido/);
    expect(validateExpression('a = 1')).not.toBeNull();
    expect(validateExpression('x; y')).not.toBeNull();
    expect(validateExpression('`x`')).not.toBeNull();
    expect(validateExpression('1001d6')).toMatch(/limite/);
  });

  it('não acessa propriedades herdadas', () => {
    expect(() => evaluate('toString', {})).toThrow(/desconhecida/);
  });

  it('variável ausente: erro ou zero', () => {
    expect(() => evaluate('x + 1')).toThrow(/desconhecida/);
    expect(evaluateNumber('x + 1', {}, { missing: 'zero' })).toBe(1);
  });

  it('divisão por zero é erro', () => {
    expect(() => evaluate('1 / 0')).toThrow(/zero/);
  });

  it('coleta variáveis', () => {
    expect([...collectVariables(parseExpression('a + b.c * max(d, 2)'))].sort()).toEqual(['a', 'b.c', 'd']);
  });

  it('identificadores começando com d não viram dados', () => {
    expect(evaluateNumber('dano + 1', { dano: 4 })).toBe(5);
    expect(evaluateNumber('defesa', { defesa: 12 })).toBe(12);
  });
});
