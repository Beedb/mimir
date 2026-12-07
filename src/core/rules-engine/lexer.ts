/**
 * Lexer da linguagem controlada de expressões do Mímir.
 *
 * A linguagem NÃO é JavaScript: não há atribuição, acesso a protótipos,
 * chamadas arbitrárias ou laços. Apenas números, booleanos, textos curtos,
 * variáveis (caminhos com ponto), dados (2d6, d20, 4d6kh3), operadores
 * aritméticos/lógicos e uma lista fechada de funções.
 */

export type TokenType =
  | 'number'
  | 'string'
  | 'dice'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'dot'
  | 'eof';

export interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

export class ExpressionError extends Error {
  constructor(
    message: string,
    public readonly pos?: number,
  ) {
    super(pos === undefined ? message : `${message} (posição ${pos + 1})`);
    this.name = 'ExpressionError';
  }
}

export const MAX_EXPRESSION_LENGTH = 2000;

const OPERATORS = ['<=', '>=', '==', '!=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '!'];
const DICE_RE = /^(\d*)d(\d+)((?:kh|kl|k)\d+)?(?![\p{L}\p{N}_])/u;
const IDENT_RE = /^[\p{L}_][\p{L}\p{N}_]*/u;
const NUMBER_RE = /^\d+(?:\.\d+)?/;

export function tokenize(source: string): Token[] {
  if (typeof source !== 'string') throw new ExpressionError('Expressão deve ser um texto.');
  if (source.length > MAX_EXPRESSION_LENGTH) {
    throw new ExpressionError(`Expressão excede ${MAX_EXPRESSION_LENGTH} caracteres.`);
  }
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const rest = source.slice(i);

    const dice = DICE_RE.exec(rest);
    if (dice && (dice[1] !== '' || i === 0 || !/[\p{L}\p{N}_.]/u.test(source[i - 1] ?? ''))) {
      tokens.push({ type: 'dice', value: dice[0], pos: i });
      i += dice[0].length;
      continue;
    }
    const num = NUMBER_RE.exec(rest);
    if (num) {
      tokens.push({ type: 'number', value: num[0], pos: i });
      i += num[0].length;
      continue;
    }
    const ident = IDENT_RE.exec(rest);
    if (ident) {
      tokens.push({ type: 'ident', value: ident[0], pos: i });
      i += ident[0].length;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = source.indexOf(ch, i + 1);
      if (end === -1) throw new ExpressionError('Texto sem aspas de fechamento', i);
      const value = source.slice(i + 1, end);
      if (value.length > 200) throw new ExpressionError('Texto literal muito longo', i);
      tokens.push({ type: 'string', value, pos: i });
      i = end + 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch, pos: i++ });
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch, pos: i++ });
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch, pos: i++ });
      continue;
    }
    if (ch === '.') {
      tokens.push({ type: 'dot', value: ch, pos: i++ });
      continue;
    }
    const op = OPERATORS.find((o) => rest.startsWith(o));
    if (op) {
      tokens.push({ type: 'op', value: op, pos: i });
      i += op.length;
      continue;
    }
    throw new ExpressionError(`Caractere inesperado "${ch}"`, i);
  }
  tokens.push({ type: 'eof', value: '', pos: source.length });
  return tokens;
}
