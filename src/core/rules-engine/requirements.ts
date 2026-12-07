/**
 * Verificação de requisitos com os três estados exigidos pelo projeto:
 * válido, atenção/revisão e inválido/incompatível.
 * Escolhas inválidas podem ser mantidas — o resultado apenas explica o problema.
 */
import { evaluate, type EvalContext } from './evaluator';

export type ValidationState = 'valid' | 'warning' | 'invalid';

export interface Requirement {
  id?: string;
  /** Expressão booleana. */
  expr: string;
  /** Mensagem explicativa exibida quando o requisito falha. */
  message: string;
  severity?: 'warning' | 'invalid';
}

export interface ValidationIssue {
  requirementId?: string;
  state: Exclude<ValidationState, 'valid'>;
  message: string;
  /** Verdadeiro quando a falha foi liberada por exceção do mestre. */
  waived?: boolean;
}

export interface ValidationResult {
  state: ValidationState;
  issues: ValidationIssue[];
}

export function worstState(states: ValidationState[]): ValidationState {
  if (states.includes('invalid')) return 'invalid';
  if (states.includes('warning')) return 'warning';
  return 'valid';
}

/**
 * @param exceptions ids de requisitos liberados (ex.: exceções configuradas na campanha).
 */
export function checkRequirements(
  requirements: Requirement[],
  ctx: EvalContext,
  exceptions: Iterable<string> = [],
): ValidationResult {
  const waived = new Set(exceptions);
  const issues: ValidationIssue[] = [];
  for (const req of requirements) {
    let ok: boolean;
    try {
      ok = Boolean(evaluate(req.expr, ctx).value);
    } catch (e) {
      issues.push({
        requirementId: req.id,
        state: 'warning',
        message: `Não foi possível verificar "${req.message}": ${(e as Error).message}`,
      });
      continue;
    }
    if (ok) continue;
    if (req.id && waived.has(req.id)) {
      issues.push({ requirementId: req.id, state: 'warning', message: `${req.message} (exceção do mestre)`, waived: true });
    } else {
      issues.push({ requirementId: req.id, state: req.severity ?? 'invalid', message: req.message });
    }
  }
  return { state: worstState(issues.map((i) => i.state)), issues };
}

export function mergeValidation(...results: ValidationResult[]): ValidationResult {
  const issues = results.flatMap((r) => r.issues);
  return { state: worstState(results.map((r) => r.state)), issues };
}
