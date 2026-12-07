import { ExpressionError, tokenize, type Token } from './lexer';

export type Node =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'var'; path: string[] }
  | { kind: 'dice'; count: number; sides: number; keep?: { mode: 'high' | 'low'; n: number }; text: string }
  | { kind: 'unary'; op: '-' | '+' | '!'; arg: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node }
  | { kind: 'call'; name: string; args: Node[] };

/** Funções permitidas. Qualquer outra chamada é rejeitada na análise. */
export const ALLOWED_FUNCTIONS: Record<string, { min: number; max: number }> = {
  min: { min: 1, max: 32 },
  max: { min: 1, max: 32 },
  floor: { min: 1, max: 1 },
  ceil: { min: 1, max: 1 },
  round: { min: 1, max: 1 },
  abs: { min: 1, max: 1 },
  clamp: { min: 3, max: 3 },
  if: { min: 3, max: 3 },
  dice: { min: 2, max: 2 },
  has: { min: 1, max: 1 },
};

export const MAX_DICE_COUNT = 1000;
export const MAX_DICE_SIDES = 1000;
const MAX_DEPTH = 64;
const MAX_NODES = 2000;

/** Palavras reservadas e nomes proibidos (evita qualquer semelhança com acesso a objetos JS). */
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

export function parseExpression(source: string): Node {
  const tokens = tokenize(source);
  let pos = 0;
  let nodes = 0;

  const peek = (): Token => tokens[pos]!;
  const next = (): Token => tokens[pos++]!;
  const make = <T extends Node>(n: T): T => {
    if (++nodes > MAX_NODES) throw new ExpressionError('Expressão muito complexa.');
    return n;
  };
  const isOp = (...ops: string[]) => {
    const t = peek();
    if (t.type === 'op' && ops.includes(t.value)) return true;
    if (t.type === 'ident' && ops.includes(t.value)) return true;
    return false;
  };

  function expr(depth: number): Node {
    if (depth > MAX_DEPTH) throw new ExpressionError('Expressão aninhada demais.');
    return or(depth);
  }
  function or(d: number): Node {
    let left = and(d);
    while (isOp('||', 'or', 'ou')) {
      next();
      left = make({ kind: 'binary', op: '||', left, right: and(d) });
    }
    return left;
  }
  function and(d: number): Node {
    let left = not(d);
    while (isOp('&&', 'and', 'e')) {
      next();
      left = make({ kind: 'binary', op: '&&', left, right: not(d) });
    }
    return left;
  }
  function not(d: number): Node {
    if (isOp('!', 'not', 'nao', 'não')) {
      next();
      return make({ kind: 'unary', op: '!', arg: not(d + 1) });
    }
    return cmp(d);
  }
  function cmp(d: number): Node {
    const left = add(d);
    if (isOp('==', '!=', '<', '<=', '>', '>=')) {
      const op = next().value;
      return make({ kind: 'binary', op, left, right: add(d) });
    }
    return left;
  }
  function add(d: number): Node {
    let left = mul(d);
    while (isOp('+', '-')) {
      const op = next().value;
      left = make({ kind: 'binary', op, left, right: mul(d) });
    }
    return left;
  }
  function mul(d: number): Node {
    let left = unary(d);
    while (isOp('*', '/', '%')) {
      const op = next().value;
      left = make({ kind: 'binary', op, left, right: unary(d) });
    }
    return left;
  }
  function unary(d: number): Node {
    if (isOp('-', '+')) {
      const op = next().value as '-' | '+';
      return make({ kind: 'unary', op, arg: unary(d + 1) });
    }
    return primary(d);
  }
  function primary(d: number): Node {
    const t = next();
    switch (t.type) {
      case 'number':
        return make({ kind: 'num', value: Number(t.value) });
      case 'string':
        return make({ kind: 'str', value: t.value });
      case 'dice':
        return make(parseDice(t));
      case 'lparen': {
        const inner = expr(d + 1);
        const close = next();
        if (close.type !== 'rparen') throw new ExpressionError('Esperado ")"', close.pos);
        return inner;
      }
      case 'ident': {
        const lower = t.value.toLowerCase();
        if (lower === 'true' || lower === 'verdadeiro') return make({ kind: 'bool', value: true });
        if (lower === 'false' || lower === 'falso') return make({ kind: 'bool', value: false });
        if (peek().type === 'lparen') {
          const fn = ALLOWED_FUNCTIONS[t.value];
          if (!fn || !Object.prototype.hasOwnProperty.call(ALLOWED_FUNCTIONS, t.value)) {
            throw new ExpressionError(`Função não permitida: ${t.value}`, t.pos);
          }
          next();
          const args: Node[] = [];
          if (peek().type !== 'rparen') {
            args.push(expr(d + 1));
            while (peek().type === 'comma') {
              next();
              args.push(expr(d + 1));
            }
          }
          const close = next();
          if (close.type !== 'rparen') throw new ExpressionError('Esperado ")" após argumentos', close.pos);
          if (args.length < fn.min || args.length > fn.max) {
            throw new ExpressionError(`Número de argumentos inválido para ${t.value}()`, t.pos);
          }
          return make({ kind: 'call', name: t.value, args });
        }
        const path = [t.value];
        while (peek().type === 'dot') {
          next();
          const seg = next();
          if (seg.type !== 'ident' && seg.type !== 'number') {
            throw new ExpressionError('Esperado nome após "."', seg.pos);
          }
          path.push(seg.value);
        }
        for (const seg of path) {
          if (FORBIDDEN_SEGMENTS.has(seg)) throw new ExpressionError(`Nome proibido: ${seg}`, t.pos);
        }
        return make({ kind: 'var', path });
      }
      default:
        throw new ExpressionError(t.type === 'eof' ? 'Expressão incompleta' : `Símbolo inesperado "${t.value}"`, t.pos);
    }
  }

  const root = expr(0);
  if (peek().type !== 'eof') throw new ExpressionError(`Símbolo inesperado "${peek().value}"`, peek().pos);
  return root;
}

function parseDice(t: Token): Node {
  const m = /^(\d*)d(\d+)(?:(kh|kl|k)(\d+))?$/.exec(t.value);
  if (!m) throw new ExpressionError(`Dado inválido: ${t.value}`, t.pos);
  const count = m[1] === '' ? 1 : Number(m[1]);
  const sides = Number(m[2]);
  if (count < 1 || count > MAX_DICE_COUNT) throw new ExpressionError(`Quantidade de dados fora do limite (1–${MAX_DICE_COUNT})`, t.pos);
  if (sides < 1 || sides > MAX_DICE_SIDES) throw new ExpressionError(`Faces fora do limite (1–${MAX_DICE_SIDES})`, t.pos);
  const node: Extract<Node, { kind: 'dice' }> = { kind: 'dice', count, sides, text: t.value };
  if (m[3]) {
    const n = Number(m[4]);
    if (n < 1 || n > count) throw new ExpressionError(`Manter ${n} dados de ${count} é inválido`, t.pos);
    node.keep = { mode: m[3] === 'kl' ? 'low' : 'high', n };
  }
  return node;
}

/** Lista as variáveis (caminhos) referenciadas por uma expressão. */
export function collectVariables(node: Node, out = new Set<string>()): Set<string> {
  switch (node.kind) {
    case 'var':
      out.add(node.path.join('.'));
      break;
    case 'unary':
      collectVariables(node.arg, out);
      break;
    case 'binary':
      collectVariables(node.left, out);
      collectVariables(node.right, out);
      break;
    case 'call':
      node.args.forEach((a) => collectVariables(a, out));
      break;
    default:
      break;
  }
  return out;
}

export function containsDice(node: Node): boolean {
  switch (node.kind) {
    case 'dice':
      return true;
    case 'unary':
      return containsDice(node.arg);
    case 'binary':
      return containsDice(node.left) || containsDice(node.right);
    case 'call':
      return node.name === 'dice' || node.args.some(containsDice);
    default:
      return false;
  }
}
