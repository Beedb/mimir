/**
 * Adaptador do Daggerheart (Livro Básico v1.1).
 *
 * Só estrutura: categorias (seguindo os capítulos do livro), tipos de conteúdo e
 * campos do editor estruturado. Nenhum texto de regra, valor ou fórmula oficial
 * é incluído — tudo vem dos pacotes. Os rótulos dos campos descrevem o que cada
 * ficha do livro registra; ajuste-os à terminologia da edição usada, se preciso.
 *
 * Fichas de personagem: `./character.ts` (valores vindos de `rules` do pacote).
 */
import type { SystemAdapter } from '../types';
import { daggerheartCharacter, DH_ATTRS } from './character';

export const daggerheart: SystemAdapter = {
  id: 'daggerheart',
  name: 'Daggerheart',
  shortName: 'DH',
  description: 'Sistema de fantasia com dados de dualidade (Esperança e Medo).',
  publisher: 'Darrington Press',
  status: 'ativo',
  accent: 'var(--color-gold)',
  creature: { type: 'adversario', levelField: 'patamar', levelLabel: 'Patamar', kindField: 'tipoAdversario' },
  // Sem rolagem de iniciativa definida: o combate usa ordem livre por padrão.
  combat: { trackers: ['pv', 'fadiga'], stats: ['dificuldade', 'limiares'] },

  character: daggerheartCharacter,
  attributes: DH_ATTRS,
  resources: [
    { id: 'pv', label: 'Pontos de Vida' },
    { id: 'fadiga', label: 'Pontos de Fadiga' },
    { id: 'esperanca', label: 'Esperança' },
    { id: 'armadura', label: 'Pontos de Armadura' },
  ],
  /** Chaves que a ficha espera; as fórmulas vêm do pacote (rules.formulas). */
  derivedKeys: [
    { key: 'evasao', label: 'Evasão', description: 'Evasão inicial da classe, ajustada pelo equipamento.' },
    { key: 'proficiencia', label: 'Proficiência', description: 'Número de dados de dano das armas.' },
    { key: 'limiarMaior', label: 'Limiar maior', description: 'Limiar base da armadura + nível.' },
    { key: 'limiarGrave', label: 'Limiar grave', description: 'Limiar base da armadura + nível.' },
    { key: 'conjuracao', label: 'Conjuração', description: 'Atributo de conjuração da subclasse e bônus das cartas.' },
  ],
  sheetBlocks: [
    { id: 'identidade', label: 'Identidade', kind: 'identity' },
    { id: 'atributos', label: 'Atributos', kind: 'attributes' },
    { id: 'combate', label: 'Combate', kind: 'combat' },
    { id: 'experiencias', label: 'Experiências', kind: 'experiences' },
    { id: 'inventario', label: 'Equipamento', kind: 'inventory' },
    { id: 'habilidades', label: 'Habilidades e cartas de domínio', kind: 'abilities' },
    { id: 'historia', label: 'História', kind: 'story' },
    { id: 'anotacoes', label: 'Anotações', kind: 'notes' },
  ],

  entryTypes: [
    { id: 'regra', label: 'Regra', plural: 'Regras', defaultCategory: 'mecanicas', fields: [], mechanics: { formulas: true } },
    {
      id: 'classe',
      label: 'Classe',
      plural: 'Classes',
      defaultCategory: 'classes',
      fields: [
        { key: 'dominios', label: 'Domínios', kind: 'list' },
        { key: 'evasaoInicial', label: 'Evasão inicial', kind: 'number' },
        { key: 'pvIniciais', label: 'PV iniciais', kind: 'number' },
        { key: 'itensDeClasse', label: 'Itens de classe', kind: 'text' },
      ],
      suggestedSections: [
        { id: 'descricao', title: 'Descrição' },
        { id: 'caracteristicas', title: 'Características de classe' },
        { id: 'subclasses', title: 'Subclasses' },
      ],
    },
    {
      id: 'subclasse',
      label: 'Subclasse',
      plural: 'Subclasses',
      defaultCategory: 'classes',
      fields: [
        { key: 'classe', label: 'Classe', kind: 'text' },
        { key: 'atributoConjuracao', label: 'Atributo de conjuração', kind: 'text' },
      ],
      suggestedSections: [
        { id: 'fundamento', title: 'Fundamento' },
        { id: 'especializacao', title: 'Especialização' },
        { id: 'maestria', title: 'Maestria' },
      ],
    },
    { id: 'ancestralidade', label: 'Ancestralidade', plural: 'Ancestralidades', defaultCategory: 'ancestralidades', fields: [], suggestedSections: [{ id: 'descricao', title: 'Descrição' }, { id: 'caracteristicas', title: 'Características' }] },
    { id: 'comunidade', label: 'Comunidade', plural: 'Comunidades', defaultCategory: 'comunidades', fields: [], suggestedSections: [{ id: 'descricao', title: 'Descrição' }, { id: 'caracteristica', title: 'Característica' }] },
    { id: 'dominio', label: 'Domínio', plural: 'Domínios', defaultCategory: 'dominios', fields: [{ key: 'classes', label: 'Classes', kind: 'list' }] },
    {
      id: 'carta-dominio',
      label: 'Carta de domínio',
      plural: 'Cartas de domínio',
      defaultCategory: 'cartas-dominio',
      fields: [
        { key: 'dominio', label: 'Domínio', kind: 'text' },
        { key: 'nivel', label: 'Nível', kind: 'number' },
        { key: 'tipoCarta', label: 'Tipo', kind: 'text' },
        { key: 'custoRecordar', label: 'Custo de recordar', kind: 'number' },
      ],
    },
    {
      id: 'arma',
      label: 'Arma',
      plural: 'Armas',
      defaultCategory: 'armas',
      fields: [
        { key: 'patamar', label: 'Patamar', kind: 'text' },
        { key: 'categoriaArma', label: 'Principal ou secundária', kind: 'text' },
        { key: 'atributo', label: 'Atributo', kind: 'text' },
        { key: 'alcance', label: 'Alcance', kind: 'text' },
        { key: 'dano', label: 'Dano', kind: 'text' },
        { key: 'empunhadura', label: 'Empunhadura', kind: 'text' },
        { key: 'caracteristica', label: 'Característica', kind: 'longtext' },
      ],
    },
    {
      id: 'armadura',
      label: 'Armadura',
      plural: 'Armaduras',
      defaultCategory: 'armaduras',
      fields: [
        { key: 'patamar', label: 'Patamar', kind: 'text' },
        { key: 'limiares', label: 'Limiares de dano', kind: 'text' },
        { key: 'pontuacaoArmadura', label: 'Pontuação de armadura', kind: 'number' },
        { key: 'caracteristica', label: 'Característica', kind: 'longtext' },
      ],
    },
    { id: 'item', label: 'Item', plural: 'Itens', defaultCategory: 'tesouro', fields: [{ key: 'tipoItem', label: 'Tipo', kind: 'text' }] },
    {
      id: 'adversario',
      label: 'Adversário',
      plural: 'Adversários',
      defaultCategory: 'adversarios',
      fields: [
        { key: 'patamar', label: 'Patamar', kind: 'text' },
        { key: 'tipoAdversario', label: 'Tipo', kind: 'text' },
        { key: 'dificuldade', label: 'Dificuldade', kind: 'number' },
        { key: 'limiares', label: 'Limiares de dano', kind: 'text' },
        { key: 'pv', label: 'PV', kind: 'number' },
        { key: 'fadiga', label: 'Pontos de fadiga', kind: 'number' },
        { key: 'ataque', label: 'Modificador de ataque', kind: 'text' },
        { key: 'ataquePadrao', label: 'Ataque padrão', kind: 'text' },
        { key: 'experiencias', label: 'Experiências', kind: 'text' },
        { key: 'motivacoes', label: 'Motivações e táticas', kind: 'longtext' },
      ],
      suggestedSections: [{ id: 'caracteristicas', title: 'Características' }],
    },
    {
      id: 'ambiente',
      label: 'Ambiente',
      plural: 'Ambientes',
      defaultCategory: 'ambientes',
      fields: [
        { key: 'patamar', label: 'Patamar', kind: 'text' },
        { key: 'tipoAmbiente', label: 'Tipo', kind: 'text' },
        { key: 'dificuldade', label: 'Dificuldade', kind: 'number' },
        { key: 'impulsos', label: 'Impulsos', kind: 'longtext' },
        { key: 'adversariosPotenciais', label: 'Adversários potenciais', kind: 'longtext' },
      ],
      suggestedSections: [{ id: 'caracteristicas', title: 'Características' }],
    },
    { id: 'condicao', label: 'Condição', plural: 'Condições', defaultCategory: 'mecanicas', fields: [{ key: 'efeito', label: 'Efeito resumido', kind: 'longtext' }] },
    { id: 'cenario', label: 'Cenário de campanha', plural: 'Cenários de campanha', defaultCategory: 'cenarios', fields: [] },
  ],

  /** Esqueleto de categorias, na ordem dos capítulos do livro. */
  defaultCategories: [
    { id: 'introducao', name: 'Introdução', order: 5, icon: 'book' },

    { id: 'preparando', name: 'Preparando-se para a Aventura', order: 10, icon: 'person' },
    { id: 'criacao', name: 'Criação de Personagem', parent: 'preparando', order: 11 },
    { id: 'dominios', name: 'Domínios', parent: 'preparando', order: 12 },
    { id: 'classes', name: 'Classes', parent: 'preparando', order: 13 },
    { id: 'ancestralidades', name: 'Ancestralidades', parent: 'preparando', order: 14 },
    { id: 'comunidades', name: 'Comunidades', parent: 'preparando', order: 15 },

    { id: 'jogando', name: 'Jogando Aventuras', order: 20, icon: 'dice' },
    { id: 'mecanicas', name: 'Mecânicas Principais', parent: 'jogando', order: 21 },
    { id: 'subindo-nivel', name: 'Subindo de Nível', parent: 'jogando', order: 22 },
    { id: 'armas', name: 'Armas', parent: 'jogando', order: 23 },
    { id: 'armaduras', name: 'Armaduras', parent: 'jogando', order: 24 },
    { id: 'tesouro', name: 'Tesouro', parent: 'jogando', order: 25 },

    { id: 'conduzindo', name: 'Conduzindo Aventuras', order: 30, icon: 'crown' },
    { id: 'mecanicas-mestre', name: 'Mecânicas do Mestre', parent: 'conduzindo', order: 31 },
    { id: 'sessoes-campanhas', name: 'Sessões e Campanhas', parent: 'conduzindo', order: 32 },

    { id: 'adversarios-ambientes', name: 'Adversários e Ambientes', order: 40, icon: 'skull' },
    { id: 'adversarios', name: 'Adversários', parent: 'adversarios-ambientes', order: 41 },
    { id: 'ambientes', name: 'Ambientes', parent: 'adversarios-ambientes', order: 42 },

    { id: 'cenarios', name: 'Cenários de Campanha', order: 50, icon: 'map' },

    { id: 'apendice', name: 'Apêndice', order: 60, icon: 'scroll' },
    { id: 'cartas-dominio', name: 'Cartas de Domínio', parent: 'apendice', order: 61 },
  ],
};
