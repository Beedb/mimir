/**
 * Adaptador do Tormenta20.
 *
 * Define apenas a estrutura do sistema: tipos de conteúdo, campos do editor
 * estruturado, atributos, recursos e o esqueleto de categorias ("armário").
 * Nenhum texto de regra, valor ou fórmula oficial é incluído aqui — tudo isso
 * deve vir dos pacotes criados/importados pelo usuário.
 */
import type { SystemAdapter } from '../types';
import { tormenta20Character } from './character';

const TAMANHOS = ['Minúsculo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Colossal'];
const ATRIBUTOS = ['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Carisma'];

export const tormenta20: SystemAdapter = {
  id: 'tormenta20',
  name: 'Tormenta20',
  shortName: 'T20',
  description: 'Sistema de fantasia medieval brasileiro ambientado em Arton.',
  publisher: 'Jambô Editora',
  status: 'ativo',
  accent: 'var(--color-crimson)',
  character: tormenta20Character,
  creature: { type: 'ameaca', levelField: 'nd', levelLabel: 'ND', kindField: 'tipoCriatura' },
  combat: { initiative: { roll: '1d20', creatureField: 'iniciativa', skill: 'Iniciativa' }, trackers: ['pv', 'pm'], stats: ['defesa'] },

  attributes: [
    { id: 'for', label: 'Força', abbr: 'FOR' },
    { id: 'des', label: 'Destreza', abbr: 'DES' },
    { id: 'con', label: 'Constituição', abbr: 'CON' },
    { id: 'int', label: 'Inteligência', abbr: 'INT' },
    { id: 'sab', label: 'Sabedoria', abbr: 'SAB' },
    { id: 'car', label: 'Carisma', abbr: 'CAR' },
  ],

  resources: [
    { id: 'pv', label: 'Pontos de Vida' },
    { id: 'pm', label: 'Pontos de Mana' },
  ],

  /** Chaves que a ficha espera. As fórmulas são fornecidas pelos pacotes (rules.formulas). */
  derivedKeys: [
    { key: 'defesa', label: 'Defesa', description: 'Fórmula de Defesa definida pelo pacote.' },
    { key: 'pvMax', label: 'PV máximos', description: 'Total de PV calculado pela classe e progressão do pacote.' },
    { key: 'pmMax', label: 'PM máximos', description: 'Total de PM calculado pela classe e progressão do pacote.' },
    { key: 'meioNivel', label: 'Metade do nível', description: 'Valor auxiliar usado em perícias, se o pacote o definir.' },
    { key: 'deslocamento', label: 'Deslocamento', description: 'Deslocamento final (raça e modificadores).' },
    { key: 'carga', label: 'Limite de carga', description: 'Limite de espaços de inventário, se definido pelo pacote.' },
  ],

  sheetBlocks: [
    { id: 'identidade', label: 'Identidade', kind: 'identity' },
    { id: 'atributos', label: 'Atributos', kind: 'attributes' },
    { id: 'combate', label: 'Combate', kind: 'combat' },
    { id: 'pericias', label: 'Perícias', kind: 'skills' },
    { id: 'inventario', label: 'Inventário', kind: 'inventory' },
    { id: 'poderes', label: 'Habilidades e Poderes', kind: 'abilities' },
    { id: 'magias', label: 'Magias', kind: 'spells' },
    { id: 'historia', label: 'História', kind: 'story' },
    { id: 'anotacoes', label: 'Anotações', kind: 'notes' },
  ],

  /** Esqueleto de categorias (Categoria → Subcategoria). Os pacotes podem reorganizar. */
  defaultCategories: [
    { id: 'personagem', name: 'Construção de Personagem', order: 10, icon: 'person' },
    { id: 'racas', name: 'Raças', parent: 'personagem', order: 11 },
    { id: 'classes', name: 'Classes', parent: 'personagem', order: 12 },
    { id: 'origens', name: 'Origens', parent: 'personagem', order: 13 },
    { id: 'divindades', name: 'Divindades', parent: 'personagem', order: 14 },

    { id: 'pericias-poderes', name: 'Perícias e Poderes', order: 20, icon: 'spark' },
    { id: 'pericias', name: 'Perícias', parent: 'pericias-poderes', order: 21 },
    { id: 'poderes', name: 'Poderes', parent: 'pericias-poderes', order: 22 },

    { id: 'equipamento', name: 'Equipamento', order: 30, icon: 'sword' },
    { id: 'armas', name: 'Armas', parent: 'equipamento', order: 31 },
    { id: 'armaduras-escudos', name: 'Armaduras e Escudos', parent: 'equipamento', order: 32 },
    { id: 'itens-gerais', name: 'Itens Gerais', parent: 'equipamento', order: 33 },
    { id: 'itens-superiores', name: 'Itens Superiores', parent: 'equipamento', order: 34 },

    { id: 'magia', name: 'Magia', order: 40, icon: 'star' },
    { id: 'magias-arcanas', name: 'Magias Arcanas', parent: 'magia', order: 41 },
    { id: 'magias-divinas', name: 'Magias Divinas', parent: 'magia', order: 42 },
    { id: 'magias-universais', name: 'Magias Universais', parent: 'magia', order: 43 },

    { id: 'jogo', name: 'Regras de Jogo', order: 50, icon: 'book' },
    { id: 'regras-gerais', name: 'Regras Gerais', parent: 'jogo', order: 51 },
    { id: 'combate', name: 'Combate', parent: 'jogo', order: 52 },
    { id: 'condicoes', name: 'Condições', parent: 'jogo', order: 53 },

    { id: 'mestre', name: 'O Mestre', order: 60, icon: 'crown' },
    { id: 'ameacas', name: 'Ameaças', parent: 'mestre', order: 61 },
    { id: 'recompensas', name: 'Recompensas', parent: 'mestre', order: 62 },
    { id: 'itens-magicos', name: 'Itens Mágicos', parent: 'mestre', order: 63 },

    { id: 'mundo', name: 'Mundo', order: 70, icon: 'map' },
  ],

  entryTypes: [
    {
      id: 'regra',
      label: 'Regra',
      plural: 'Regras',
      defaultCategory: 'regras-gerais',
      fields: [],
      mechanics: { formulas: true, modifiers: true },
    },
    {
      id: 'raca',
      label: 'Raça',
      plural: 'Raças',
      defaultCategory: 'racas',
      fields: [
        { key: 'atributos', label: 'Modificadores de atributo', kind: 'text', placeholder: 'Conforme o livro' },
        { key: 'tamanho', label: 'Tamanho', kind: 'select', options: TAMANHOS },
        { key: 'deslocamento', label: 'Deslocamento (m)', kind: 'number' },
        { key: 'habilidades', label: 'Habilidades de raça', kind: 'list' },
      ],
      suggestedSections: [
        { id: 'descricao', title: 'Descrição' },
        { id: 'habilidades', title: 'Habilidades de Raça' },
        { id: 'referencias', title: 'Referências' },
      ],
      mechanics: { modifiers: true, actions: true },
    },
    {
      id: 'classe',
      label: 'Classe',
      plural: 'Classes',
      defaultCategory: 'classes',
      fields: [
        { key: 'pvIniciais', label: 'PV iniciais', kind: 'expression', help: 'Expressão; ex.: use variáveis como "con".' },
        { key: 'pvPorNivel', label: 'PV por nível', kind: 'expression' },
        { key: 'pmPorNivel', label: 'PM por nível', kind: 'expression' },
        { key: 'pericias', label: 'Perícias da classe', kind: 'list' },
        { key: 'periciasEscolha', label: 'Perícias à escolha', kind: 'text' },
        { key: 'proficiencias', label: 'Proficiências', kind: 'list' },
        { key: 'atributoChave', label: 'Atributo-chave', kind: 'select', options: ATRIBUTOS },
      ],
      suggestedSections: [
        { id: 'descricao', title: 'Descrição' },
        { id: 'caracteristicas', title: 'Características' },
        { id: 'habilidades', title: 'Habilidades de Classe' },
        { id: 'progressao', title: 'Progressão' },
        { id: 'referencias', title: 'Referências' },
      ],
      mechanics: { requirements: true, modifiers: true, actions: true, progression: true, formulas: true },
    },
    {
      id: 'origem',
      label: 'Origem',
      plural: 'Origens',
      defaultCategory: 'origens',
      fields: [
        { key: 'itens', label: 'Itens', kind: 'list' },
        { key: 'beneficios', label: 'Benefícios', kind: 'list' },
      ],
      mechanics: { modifiers: true },
    },
    {
      id: 'divindade',
      label: 'Divindade',
      plural: 'Divindades',
      defaultCategory: 'divindades',
      fields: [
        { key: 'crencas', label: 'Crenças e objetivos', kind: 'longtext' },
        { key: 'simbolo', label: 'Símbolo sagrado', kind: 'text' },
        { key: 'energia', label: 'Canalizar energia', kind: 'text' },
        { key: 'armaPreferida', label: 'Arma preferida', kind: 'text' },
        { key: 'devotos', label: 'Devotos', kind: 'list' },
        { key: 'poderesConcedidos', label: 'Poderes concedidos', kind: 'list' },
        { key: 'obrigacoes', label: 'Obrigações e restrições', kind: 'longtext' },
      ],
    },
    {
      id: 'pericia',
      label: 'Perícia',
      plural: 'Perícias',
      defaultCategory: 'pericias',
      fields: [
        { key: 'atributo', label: 'Atributo', kind: 'select', options: ATRIBUTOS },
        { key: 'somenteTreinada', label: 'Somente treinada', kind: 'boolean' },
        { key: 'penalidadeArmadura', label: 'Sofre penalidade de armadura', kind: 'boolean' },
      ],
      mechanics: { formulas: true },
    },
    {
      id: 'poder',
      label: 'Poder',
      plural: 'Poderes',
      defaultCategory: 'poderes',
      fields: [
        { key: 'tipoPoder', label: 'Tipo de poder', kind: 'text', placeholder: 'Ex.: combate, destino, magia, concedido…' },
        { key: 'preRequisitos', label: 'Pré-requisitos (texto)', kind: 'text' },
      ],
      mechanics: { requirements: true, modifiers: true, actions: true },
    },
    {
      id: 'magia',
      label: 'Magia',
      plural: 'Magias',
      defaultCategory: 'magia',
      fields: [
        { key: 'tipo', label: 'Tipo', kind: 'select', options: ['Arcana', 'Divina', 'Universal'] },
        { key: 'circulo', label: 'Círculo', kind: 'select', options: ['1º', '2º', '3º', '4º', '5º'] },
        { key: 'escola', label: 'Escola', kind: 'text' },
        { key: 'execucao', label: 'Execução', kind: 'text' },
        { key: 'alcance', label: 'Alcance', kind: 'text' },
        { key: 'alvoArea', label: 'Alvo / Área / Efeito', kind: 'text' },
        { key: 'duracao', label: 'Duração', kind: 'text' },
        { key: 'resistencia', label: 'Resistência', kind: 'text' },
        { key: 'aprimoramentos', label: 'Aprimoramentos', kind: 'longtext' },
      ],
      mechanics: { requirements: true, actions: true },
    },
    {
      id: 'arma',
      label: 'Arma',
      plural: 'Armas',
      defaultCategory: 'armas',
      fields: [
        { key: 'proficiencia', label: 'Proficiência', kind: 'text' },
        { key: 'empunhadura', label: 'Empunhadura', kind: 'text' },
        { key: 'preco', label: 'Preço', kind: 'text' },
        { key: 'dano', label: 'Dano', kind: 'expression', help: 'Ex.: 1d8' },
        { key: 'critico', label: 'Crítico', kind: 'text' },
        { key: 'alcance', label: 'Alcance', kind: 'text' },
        { key: 'tipoDano', label: 'Tipo de dano', kind: 'text' },
        { key: 'espacos', label: 'Espaços', kind: 'number' },
      ],
      mechanics: { modifiers: true, actions: true },
    },
    {
      id: 'armadura',
      label: 'Armadura / Escudo',
      plural: 'Armaduras e Escudos',
      defaultCategory: 'armaduras-escudos',
      fields: [
        { key: 'categoria', label: 'Categoria', kind: 'text', placeholder: 'Leve, pesada, escudo…' },
        { key: 'preco', label: 'Preço', kind: 'text' },
        { key: 'bonusDefesa', label: 'Bônus na Defesa', kind: 'number' },
        { key: 'penalidade', label: 'Penalidade de armadura', kind: 'number' },
        { key: 'espacos', label: 'Espaços', kind: 'number' },
      ],
      mechanics: { modifiers: true },
    },
    {
      id: 'item',
      label: 'Item',
      plural: 'Itens',
      defaultCategory: 'itens-gerais',
      fields: [
        { key: 'categoriaItem', label: 'Categoria do item', kind: 'text' },
        { key: 'preco', label: 'Preço', kind: 'text' },
        { key: 'espacos', label: 'Espaços', kind: 'number' },
      ],
      mechanics: { modifiers: true, actions: true },
    },
    {
      id: 'item-magico',
      label: 'Item Mágico',
      plural: 'Itens Mágicos',
      defaultCategory: 'itens-magicos',
      fields: [
        { key: 'tipoItem', label: 'Tipo', kind: 'text' },
        { key: 'categoriaMagica', label: 'Categoria (menor, médio, maior…)', kind: 'text' },
        { key: 'preco', label: 'Preço', kind: 'text' },
        { key: 'espacos', label: 'Espaços', kind: 'number' },
      ],
      mechanics: { requirements: true, modifiers: true, actions: true },
    },
    {
      id: 'condicao',
      label: 'Condição',
      plural: 'Condições',
      defaultCategory: 'condicoes',
      fields: [{ key: 'efeito', label: 'Efeito resumido', kind: 'longtext' }],
      mechanics: { modifiers: true },
    },
    {
      id: 'ameaca',
      label: 'Ameaça',
      plural: 'Ameaças',
      defaultCategory: 'ameacas',
      fields: [
        { key: 'nd', label: 'ND', kind: 'text' },
        { key: 'tipoCriatura', label: 'Tipo', kind: 'text' },
        { key: 'tamanho', label: 'Tamanho', kind: 'select', options: TAMANHOS },
        { key: 'iniciativa', label: 'Iniciativa', kind: 'text' },
        { key: 'percepcao', label: 'Percepção', kind: 'text' },
        { key: 'defesa', label: 'Defesa', kind: 'number' },
        { key: 'pv', label: 'PV', kind: 'number' },
        { key: 'pm', label: 'PM', kind: 'number' },
        { key: 'deslocamento', label: 'Deslocamento', kind: 'text' },
        { key: 'ataques', label: 'Ataques', kind: 'longtext' },
        { key: 'atributos', label: 'Atributos', kind: 'text' },
        { key: 'pericias', label: 'Perícias', kind: 'text' },
        { key: 'tesouro', label: 'Tesouro', kind: 'text' },
      ],
      mechanics: { actions: true },
    },
    {
      id: 'local',
      label: 'Local / Lore',
      plural: 'Locais e Lore',
      defaultCategory: 'mundo',
      fields: [],
    },
  ],
};
