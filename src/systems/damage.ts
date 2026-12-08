/**
 * Dano sofrido (Tormenta20, "Ordem" em Regras do Jogo): primeiro o teste de resistência (metade; Evasão zera ao
 * passar e, aprimorada, reduz à metade ao falhar), depois cada efeito de metade (ex.: Durão), por fim a redução de
 * dano (geral + a do tipo). Divisões arredondam para baixo. Imunidade ao tipo zera; perda de vida ignora RD.
 */
export type DamageSave = 'none' | 'reflexosPassou' | 'reflexosFalhou' | 'outroPassou';

export interface DamageInput {
  amount: number;
  type: string;
  save: DamageSave;
  halvings: number;
  evasion: number;
  rd: Record<string, number>;
  immune: string[];
}

export function damageTaken(d: DamageInput): number {
  if (d.type !== 'perdaVida' && d.immune.includes(d.type)) return 0;
  let v = Math.max(0, Math.floor(d.amount));
  if (d.save === 'reflexosPassou') v = d.evasion >= 1 ? 0 : Math.floor(v / 2);
  else if (d.save === 'reflexosFalhou') v = d.evasion >= 2 ? Math.floor(v / 2) : v;
  else if (d.save === 'outroPassou') v = Math.floor(v / 2);
  for (let i = 0; i < d.halvings; i++) v = Math.floor(v / 2);
  if (d.type !== 'perdaVida') v -= (d.rd.geral ?? 0) + (d.type !== 'geral' ? (d.rd[d.type] ?? 0) : 0);
  return Math.max(0, v);
}

export const DAMAGE_TYPES: { id: string; label: string }[] = [
  { id: 'geral', label: 'Dano (sem tipo)' },
  { id: 'corte', label: 'Corte' },
  { id: 'impacto', label: 'Impacto' },
  { id: 'perfuracao', label: 'Perfuração' },
  { id: 'acido', label: 'Ácido' },
  { id: 'eletricidade', label: 'Eletricidade' },
  { id: 'fogo', label: 'Fogo' },
  { id: 'frio', label: 'Frio' },
  { id: 'luz', label: 'Luz' },
  { id: 'trevas', label: 'Trevas' },
  { id: 'essencia', label: 'Essência' },
  { id: 'psiquico', label: 'Psíquico' },
  { id: 'perdaVida', label: 'Perda de vida (ignora RD)' },
];
