/**
 * Custo final de uma magia: base (já com aprimoramentos) + ajuste (aumentos somados e a maior redução, que "não são
 * cumulativas"); depois, se for o caso, à metade (arredondando para baixo). "Uma habilidade nunca pode ter seu custo
 * reduzido para menos de 1 PM."
 */
export function finalSpellCost(base: number, adjust: number, half: boolean): number {
  if (!adjust && !half) return base;
  let cost = base + adjust;
  if (half) cost = Math.floor(cost / 2);
  return Math.max(1, cost);
}
