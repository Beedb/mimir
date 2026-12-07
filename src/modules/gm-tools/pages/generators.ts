/**
 * Catálogo dos geradores. Cada gerador usa apenas fontes reais:
 * tabelas dos pacotes, assuntos dos pacotes ou listas pessoais do mestre.
 * Nenhum gerador inventa regras ou dados "oficiais".
 */
import type { ListKind } from '@/core/gm/types';
import type { IconName } from '@/shared/components/uiAll';

export type GeneratorSource =
  | { type: 'tabela'; match: RegExp }
  | { type: 'lista'; list: ListKind; related?: RegExp }
  | { type: 'conteudo'; types: RegExp; any?: string }
  | { type: 'npc' }
  | { type: 'encontro' }
  | { type: 'combinacao' };

export interface GeneratorDef {
  id: string;
  label: string;
  icon: IconName;
  description: string;
  source: GeneratorSource;
}

export const GENERATORS: GeneratorDef[] = [
  { id: 'npcs', label: 'NPCs', icon: 'person', description: 'Nome (suas listas) + raça/ancestralidade, classe e origem/comunidade sorteadas dos pacotes; vira NPC com um clique.', source: { type: 'npc' } },
  { id: 'tesouros', label: 'Tesouros', icon: 'crown', description: 'Rola as tabelas de tesouro dos pacotes (por ND, quando a tabela agrupa assim).', source: { type: 'tabela', match: /tesour/i } },
  {
    id: 'recompensas',
    label: 'Recompensas',
    icon: 'star',
    description: 'Riquezas, itens diversos, equipamentos, poções e itens mágicos das tabelas dos pacotes.',
    source: { type: 'tabela', match: /riquez|recompens|itens|po[cç][oõ]es|acess[oó]rios|m[aá]gic|equipamento|espec[ií]fic/i },
  },
  { id: 'nomes', label: 'Nomes', icon: 'note', description: 'Sorteia das suas listas de nomes (com pesos).', source: { type: 'lista', list: 'nomes' } },
  { id: 'eventos', label: 'Eventos', icon: 'spark', description: 'Suas listas de eventos e as tabelas de eventos dos pacotes (viagens, perseguições…).', source: { type: 'lista', list: 'eventos', related: /evento|viage|persegu/i } },
  { id: 'ocorrencias', label: 'Ocorrências', icon: 'alert', description: 'Ocorrências e complicações das suas listas e das tabelas dos pacotes.', source: { type: 'lista', list: 'ocorrencias', related: /consequ|desafio|situa|portas/i } },
  { id: 'missoes', label: 'Missões', icon: 'scroll', description: 'Missões das suas listas; ideias de aventura das tabelas dos pacotes.', source: { type: 'lista', list: 'missoes', related: /ideia|masmorra|busca/i } },
  { id: 'ganchos', label: 'Ganchos', icon: 'link', description: 'Ganchos narrativos das suas listas.', source: { type: 'lista', list: 'ganchos', related: /ideia/i } },
  { id: 'itens', label: 'Itens', icon: 'sword', description: 'Itens sorteados dos assuntos dos pacotes, com filtros por tipo e campos.', source: { type: 'conteudo', types: /item|arma|armadura|equip|po[cç]/i } },
  { id: 'artefatos', label: 'Artefatos', icon: 'eyeOfMimir', description: 'Itens marcados como artefato nos pacotes.', source: { type: 'conteudo', types: /item|arma|armadura/i, any: 'artefato' } },
  { id: 'encontros', label: 'Encontros', icon: 'swords', description: 'Criaturas dos pacotes por nível de desafio, tipo e etiqueta. Sem balanceamento automático; “Iniciar combate” leva o encontro ao gerenciador.', source: { type: 'encontro' } },
  { id: 'combinacao', label: 'Combinação livre', icon: 'merge', description: 'Modelo próprio que mistura suas listas e rolagens, ex.: "{Nomes} chega com {1d4} notícias".', source: { type: 'combinacao' } },
];
