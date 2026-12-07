/**
 * Motor de regras genérico e declarativo.
 * Interpreta definições de pacotes sem executar JavaScript arbitrário.
 */
export { tokenize, ExpressionError, MAX_EXPRESSION_LENGTH } from './lexer';
export { parseExpression, collectVariables, containsDice, ALLOWED_FUNCTIONS, type Node } from './parser';
export {
  evaluate,
  evaluateNumber,
  evaluateBoolean,
  validateExpression,
  compile,
  type EvalContext,
  type EvalOptions,
  type EvalResult,
  type Value,
} from './evaluator';
export { cryptoRoller, seededRoller, fixedRoller, rollDice, type DiceRoller, type DiceRollRecord } from './dice';
export { computeDerived, type Modifier, type ModifierOp, type DerivedResult, type DerivedBreakdown } from './derived';
export {
  checkRequirements,
  mergeValidation,
  worstState,
  type Requirement,
  type ValidationResult,
  type ValidationState,
  type ValidationIssue,
} from './requirements';
export {
  planAction,
  applyChanges,
  revertChanges,
  type ActionDefinition,
  type ActionPlan,
  type ActorState,
  type Change,
  type ActionEffect,
} from './actions';
export { rollFormula, type RollResult } from './roll';
