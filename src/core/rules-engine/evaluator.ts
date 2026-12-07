import { ExpressionError } from './lexer';
import { MAX_DICE_COUNT, MAX_DICE_SIDES, parseExpression, type Node } from './parser';
import { rollDice, type DiceRoller, type DiceRollRecord } from './dice';

export type Value = number | boolean | string;

export interface EvalOptions {
  /** Necessário para expressões com dados. Sem ele, dados geram erro. */
  roller?: DiceRoller;
  /** Comportamento para variáveis ausentes: erro (padrão) ou zero. */
  missing?: 'error' | 'zero';
}

export interface EvalResult {
  value: Value;
  dice: DiceRollRecord[];
}

export type EvalContext = Record<string, unknown>;

const cache = new Map<string, Node>();
const CACHE_LIMIT = 500;

/** Analisa com cache (expressões de pacotes se repetem muito). */
export function compile(source: string): Node {
  const hit = cache.get(source);
  if (hit) return hit;
  const node = parseExpression(source);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(source, node);
  return node;
}

export function evaluate(source: string | Node, ctx: EvalContext = {}, opts: EvalOptions = {}): EvalResult {
  const node = typeof source === 'string' ? compile(source) : source;
  const dice: DiceRollRecord[] = [];
  const value = evalNode(node, ctx, opts, dice);
  return { value, dice };
}

/** Avalia e exige resultado numérico. */
export function evaluateNumber(source: string | Node, ctx: EvalContext = {}, opts: EvalOptions = {}): number {
  const { value } = evaluate(source, ctx, opts);
  return toNumber(value);
}

/** Avalia e converte para booleano. */
export function evaluateBoolean(source: string | Node, ctx: EvalContext = {}, opts: EvalOptions = {}): boolean {
  const { value } = evaluate(source, ctx, opts);
  return toBoolean(value);
}

export function resolvePath(ctx: EvalContext, path: string[]): unknown {
  let cur: unknown = ctx;
  for (const seg of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

function toNumber(v: Value): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v);
  if (Number.isNaN(n)) throw new ExpressionError(`Valor "${v}" não é numérico.`);
  return n;
}

function toBoolean(v: Value): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return v.length > 0;
}

function evalNode(node: Node, ctx: EvalContext, opts: EvalOptions, dice: DiceRollRecord[]): Value {
  switch (node.kind) {
    case 'num':
    case 'str':
    case 'bool':
      return node.value;
    case 'var': {
      const v = resolvePath(ctx, node.path);
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v;
      if (v === undefined || v === null) {
        if (opts.missing === 'zero') return 0;
        throw new ExpressionError(`Variável desconhecida: ${node.path.join('.')}`);
      }
      throw new ExpressionError(`Variável "${node.path.join('.')}" não é um valor simples.`);
    }
    case 'dice': {
      if (!opts.roller) throw new ExpressionError(`Rolagem "${node.text}" exige um rolador.`);
      const rec = rollDice(node.count, node.sides, opts.roller, node.keep, node.text);
      dice.push(rec);
      return rec.total;
    }
    case 'unary': {
      const a = evalNode(node.arg, ctx, opts, dice);
      if (node.op === '!') return !toBoolean(a);
      return node.op === '-' ? -toNumber(a) : toNumber(a);
    }
    case 'binary': {
      if (node.op === '&&') {
        return toBoolean(evalNode(node.left, ctx, opts, dice)) && toBoolean(evalNode(node.right, ctx, opts, dice));
      }
      if (node.op === '||') {
        return toBoolean(evalNode(node.left, ctx, opts, dice)) || toBoolean(evalNode(node.right, ctx, opts, dice));
      }
      const l = evalNode(node.left, ctx, opts, dice);
      const r = evalNode(node.right, ctx, opts, dice);
      switch (node.op) {
        case '==':
          return typeof l === 'string' || typeof r === 'string' ? String(l) === String(r) : toNumber(l) === toNumber(r);
        case '!=':
          return typeof l === 'string' || typeof r === 'string' ? String(l) !== String(r) : toNumber(l) !== toNumber(r);
        case '<':
          return toNumber(l) < toNumber(r);
        case '<=':
          return toNumber(l) <= toNumber(r);
        case '>':
          return toNumber(l) > toNumber(r);
        case '>=':
          return toNumber(l) >= toNumber(r);
        case '+':
          return toNumber(l) + toNumber(r);
        case '-':
          return toNumber(l) - toNumber(r);
        case '*':
          return toNumber(l) * toNumber(r);
        case '/': {
          const d = toNumber(r);
          if (d === 0) throw new ExpressionError('Divisão por zero.');
          return toNumber(l) / d;
        }
        case '%': {
          const d = toNumber(r);
          if (d === 0) throw new ExpressionError('Divisão por zero.');
          return toNumber(l) % d;
        }
        default:
          throw new ExpressionError(`Operador desconhecido: ${node.op}`);
      }
    }
    case 'call':
      return evalCall(node.name, node.args, ctx, opts, dice);
  }
}

function evalCall(name: string, args: Node[], ctx: EvalContext, opts: EvalOptions, dice: DiceRollRecord[]): Value {
  const num = (i: number) => toNumber(evalNode(args[i]!, ctx, opts, dice));
  switch (name) {
    case 'min':
      return Math.min(...args.map((_, i) => num(i)));
    case 'max':
      return Math.max(...args.map((_, i) => num(i)));
    case 'floor':
      return Math.floor(num(0));
    case 'ceil':
      return Math.ceil(num(0));
    case 'round':
      return Math.round(num(0));
    case 'abs':
      return Math.abs(num(0));
    case 'clamp':
      return Math.min(Math.max(num(0), num(1)), num(2));
    case 'if':
      return toBoolean(evalNode(args[0]!, ctx, opts, dice))
        ? evalNode(args[1]!, ctx, opts, dice)
        : evalNode(args[2]!, ctx, opts, dice);
    case 'has': {
      const a = args[0]!;
      if (a.kind !== 'var') throw new ExpressionError('has() aceita apenas uma variável.');
      const v = resolvePath(ctx, a.path);
      return v !== undefined && v !== null && v !== false && v !== 0 && v !== '';
    }
    case 'dice': {
      if (!opts.roller) throw new ExpressionError('dice() exige um rolador.');
      const count = Math.floor(num(0));
      const sides = Math.floor(num(1));
      if (count < 0 || count > MAX_DICE_COUNT) throw new ExpressionError('Quantidade de dados fora do limite.');
      if (sides < 1 || sides > MAX_DICE_SIDES) throw new ExpressionError('Faces fora do limite.');
      if (count === 0) return 0;
      const rec = rollDice(count, sides, opts.roller, undefined, `${count}d${sides}`);
      dice.push(rec);
      return rec.total;
    }
    default:
      throw new ExpressionError(`Função não permitida: ${name}`);
  }
}

/** Valida a sintaxe sem avaliar. Retorna mensagem de erro ou null. */
export function validateExpression(source: string): string | null {
  try {
    parseExpression(source);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
