/**
 * Pacote de TESTE de Daggerheart — classe, ancestralidade, comunidade, tabelas e
 * fórmulas FICTÍCIAS, só para testes. Não reproduzem o livro.
 */
import type { PackageInput } from '@/core/packages/schema';

const weaponTable = '| Nome | Atributo | Alcance | Dano | Empunhadura | Habilidade |\n|---|---|---|---|---|---|\n| Cajado de ensaio | Instinto | Distante | d6+1 mág | Duas mãos | — |';
const armorTable = '| Nome | Limiares Base | Armadura Base | Habilidade |\n|---|---|---|---|\n| Manto de ensaio | 4 / 9 | 2 | — |';

export function daggerheartTestPackage(): PackageInput {
  return {
    format: 'mimir.package',
    formatVersion: 1,
    id: 'teste-dh',
    name: 'Pacote de Teste DH',
    system: 'daggerheart',
    version: '1.0.0',
    origin: 'homebrew',
    description: 'Conteúdo fictício para testes de fichas de Daggerheart.',
    sources: [{ id: 'manual-teste', title: 'Manual de Teste' }],
    categories: [
      { id: 'classes', name: 'Classes', order: 1 },
      { id: 'povos', name: 'Povos', order: 2 },
      { id: 'equipamento', name: 'Equipamento', order: 3 },
      { id: 'cartas', name: 'Cartas', order: 4 },
    ],
    entries: [
      {
        id: 'vigia',
        type: 'classe',
        title: 'Vigia de Teste',
        category: 'classes',
        sections: [{ id: 'subclasses', title: 'Subclasses de Vigia', sections: [{ id: 'atalaia', title: 'Atalaia' }] }],
        mechanics: { fields: { dominios: ['Névoa', 'Pedra'], evasaoInicial: 7, pvIniciais: 4 } },
      },
      {
        id: 'povo-dh',
        type: 'ancestralidade',
        title: 'Povo de Ensaio',
        category: 'povos',
        sections: [{ id: 'hab', title: 'Habilidades de Ancestralidade', content: '**Passo de Ensaio:** texto fictício um.\n\n**Olhar de Ensaio:** texto fictício dois.' }],
      },
      {
        id: 'povo2-dh',
        type: 'ancestralidade',
        title: 'Gente de Prova',
        category: 'povos',
        sections: [{ id: 'hab', title: 'Habilidades de Ancestralidade', content: '**Pele de Prova:** texto fictício três.\n\n**Salto de Prova:** texto fictício quatro.' }],
      },
      { id: 'vila-dh', type: 'comunidade', title: 'Vila de Ensaio', category: 'povos', sections: [] },
      { id: 'armas-principais', type: 'regra', title: 'Armas de Ensaio', category: 'equipamento', sections: [{ id: 'p1', title: '1º Patamar (Nível 1)', content: weaponTable }] },
      { id: 'armaduras', type: 'regra', title: 'Armaduras de Ensaio', category: 'equipamento', sections: [{ id: 'p1', title: '1º Patamar (Nível 1)', content: armorTable }] },
      { id: 'carta-nevoa-1', type: 'carta-dominio', title: 'Véu de Ensaio', category: 'cartas', sections: [], mechanics: { fields: { dominio: 'Névoa', nivel: 1 } } },
      { id: 'carta-pedra-2', type: 'carta-dominio', title: 'Muralha de Ensaio', category: 'cartas', sections: [], mechanics: { fields: { dominio: 'Pedra', nivel: 2, custoRecordar: 2, custos: ['esperanca|1'], situacoes: ['firme|Firme de ensaio'] }, modifiers: [{ target: 'evasao', op: 'add', value: '1', condition: 'situacao.firme > 0' }] } },
    ],
    rules: {
      formulas: {
        proficiencia: '1',
        evasao: 'classe.evasao + equipamento.evasao',
        limiarMaior: 'equipamento.limiarMaior + nivel',
        limiarGrave: 'equipamento.limiarGrave + nivel',
        pvMax: 'classe.pv',
        fadigaMax: '3',
        esperancaMax: '4',
        esperancaInicial: '1',
        armaduraMax: 'equipamento.armadura',
        experienciasIniciais: '2',
        experienciaValor: '1',
        patamar: 'if(nivel >= 2, 2, 1)',
        nivelMaximo: '3',
        avancosPorNivel: '2',
      },
      tables: [
        { id: 'distribuicao-atributos', title: 'Distribuição', columns: ['Modificador'], rows: ['+1', '+1', '0', '0', '0', '-1'].map((v) => ({ cells: [v] })) },
        {
          id: 'avancos',
          title: 'Opções de avanço',
          columns: ['Opção', 'Texto', '2º', '3º', '4º', 'Escolhas'],
          rows: [
            ['pv', 'Mais vida de ensaio', '1', '0', '0', '1'],
            ['evasao', 'Mais esquiva de ensaio', '1', '0', '0', '1'],
          ].map((cells) => ({ cells })),
        },
      ],
      resources: [
        { id: 'pv', name: 'PV', max: 'pvMax' },
        { id: 'fadiga', name: 'PF', max: 'fadigaMax' },
        { id: 'esperanca', name: 'Esperança', max: 'esperancaMax' },
        { id: 'armadura', name: 'PA', max: 'armaduraMax' },
      ],
    },
  };
}
