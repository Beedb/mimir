/**
 * Pacote de TESTE para fichas — raça, classe, perícias, itens, tabelas e fórmulas
 * FICTÍCIOS, criados apenas para testes. Não reproduzem regras oficiais.
 */
import type { PackageInput } from '@/core/packages/schema';

export function characterTestPackage(): PackageInput {
  const skill = (id: string, title: string, atributo: string, armadura = false) => ({
    id,
    type: 'pericia',
    title,
    category: 'pericias',
    sections: [],
    mechanics: { fields: { atributo, somenteTreinada: false, penalidadeArmadura: armadura } },
  });
  return {
    format: 'mimir.package',
    formatVersion: 1,
    id: 'teste-fichas',
    name: 'Pacote de Teste de Fichas',
    system: 'tormenta20',
    version: '1.0.0',
    origin: 'homebrew',
    description: 'Conteúdo fictício para testes de personagens.',
    sources: [{ id: 'manual-teste', title: 'Manual de Teste' }],
    categories: [
      { id: 'personagem', name: 'Personagem', order: 1 },
      { id: 'racas', name: 'Raças', parent: 'personagem', order: 2 },
      { id: 'classes', name: 'Classes', parent: 'personagem', order: 3 },
      { id: 'origens', name: 'Origens', parent: 'personagem', order: 4 },
      { id: 'pericias', name: 'Perícias', order: 5 },
      { id: 'equipamento', name: 'Equipamento', order: 6 },
      { id: 'magia', name: 'Magia', order: 7 },
    ],
    entries: [
      {
        id: 'povo-teste',
        type: 'raca',
        title: 'Povo Teste',
        summary: 'Raça fictícia.',
        category: 'racas',
        sections: [],
        mechanics: { fields: { atributos: 'Força +1, Constituição +1, Carisma –1', deslocamento: 7, tamanho: 'Médio', habilidades: ['Pele Dura'] } },
      },
      {
        id: 'povo-livre',
        type: 'raca',
        title: 'Povo Livre',
        category: 'racas',
        sections: [],
        mechanics: { fields: { atributos: '+1 em Dois Atributos Diferentes (exceto Força), Força –1', deslocamento: 9 } },
      },
      {
        id: 'guardiao',
        type: 'classe',
        title: 'Guardião',
        summary: 'Classe fictícia.',
        category: 'classes',
        sections: [],
        mechanics: {
          fields: {
            pvIniciais: '10 + atributos.con',
            pvPorNivel: '3 + atributos.con',
            pmPorNivel: '2',
            pericias: ['Briga (For) ou Mira (Des)', 'Resistência (Con)'],
            periciasEscolha: 'mais 1 a sua escolha entre Alerta (Sab) e Furtividade (Des)',
            proficiencias: ['Armas marciais'],
          },
          progression: [
            { level: 1, note: 'Guarda firme' },
            { level: 2, note: 'Postura defensiva, poder de guardião', choices: [{ id: 'poder-2', label: 'Poder de guardião', count: 1, from: { type: 'poder' } }] },
          ],
        },
      },
      {
        id: 'andarilho',
        type: 'origem',
        title: 'Andarilho',
        category: 'origens',
        sections: [],
        mechanics: { fields: { itens: ['Mochila velha'], beneficios: ['Alerta (perícia)'] } },
      },
      skill('briga', 'Briga', 'Força'),
      skill('mira', 'Mira', 'Destreza'),
      skill('resistencia', 'Resistência', 'Constituição'),
      skill('alerta', 'Alerta', 'Sabedoria'),
      skill('furtividade', 'Furtividade', 'Destreza', true),
      {
        id: 'lanca-teste',
        type: 'arma',
        title: 'Lança Teste',
        category: 'equipamento',
        tags: ['Marcial', 'Corpo a corpo'],
        sections: [],
        mechanics: { fields: { proficiencia: 'Marcial', dano: '1d8', critico: 'x3', alcance: '—', espacos: 2 } },
      },
      {
        id: 'couraca-teste',
        type: 'armadura',
        title: 'Couraça Teste',
        category: 'equipamento',
        sections: [],
        mechanics: { fields: { categoria: 'Armadura pesada', bonusDefesa: 5, penalidade: -2, espacos: 4 } },
      },
      {
        id: 'faisca-teste',
        type: 'magia',
        title: 'Faísca Teste',
        category: 'magia',
        sections: [],
        mechanics: { fields: { circulo: '2º', aprimoramentos: '- **+1 PM:** aumenta o alcance de teste.\n- **+3 PM:** muda o alvo de teste.' } },
      },
      { id: 'golpe-teste', type: 'poder', title: 'Golpe Teste', category: 'magia', sections: [], mechanics: { fields: { preRequisitos: 'For 4, Base Teste' } } },
      { id: 'base-teste', type: 'poder', title: 'Base Teste', category: 'magia', sections: [] },
    ],
    rules: {
      formulas: {
        meioNivel: 'floor(nivel / 2)',
        pontosAtributos: '5',
        bonusTreino: '2',
        defesa: '10 + if(equipamento.armaduraPesada, 0, atributos.des) + equipamento.armadura + equipamento.escudo',
        pvMax: 'classe.pvIniciais + classe.pvSubsequentes',
        pmMax: 'classe.pmTotal',
        deslocamento: 'raca.deslocamento',
        carga: '10 + 2 * atributos.for',
        valorPericia: 'meioNivel + pericia.atributo + if(pericia.treinada, bonusTreino, 0) + if(pericia.armadura, equipamento.penalidade, 0) + pericia.outros',
        bonusAtaque: 'if(arma.distancia, pericias.mira, pericias.briga)',
        bonusDano: 'if(arma.distancia, 0, atributos.for)',
        custoMagia: 'magia.circulo * 2',
      },
      tables: [
        {
          id: 'tabela-1-1-atributos',
          title: 'Tabela 1-1: Atributos (teste)',
          columns: ['Valor', 'Custo', 'Rolagem'],
          rows: [
            { cells: ['–1', '–1', '6 ou menos'] },
            { cells: ['0', '0', '7-10'] },
            { cells: ['1', '1', '11-13'] },
            { cells: ['2', '2', '14-16'] },
            { cells: ['3', '4', '17 ou mais'] },
          ],
        },
        {
          id: 'tabela-1-4-niveis',
          title: 'Tabela 1-4: Níveis (teste)',
          columns: ['Nível', 'XP'],
          rows: [{ cells: ['1º', '0'] }, { cells: ['2º', '500'] }, { cells: ['3º', '1.500'] }],
        },
        {
          id: 'tabela-3-1-dinheiro',
          title: 'Tabela 3-1: Dinheiro (teste)',
          columns: ['Nível', 'Dinheiro'],
          rows: [{ cells: ['1º', '2d4'] }, { cells: ['2º', '100'] }],
        },
      ],
      resources: [
        { id: 'pv', name: 'Pontos de Vida', max: 'pvMax' },
        { id: 'pm', name: 'Pontos de Mana', max: 'pmMax' },
      ],
    },
  };
}
