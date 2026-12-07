/**
 * Pacote de TESTE — conteúdo fictício criado apenas para testes automatizados.
 * Não representa nenhuma regra oficial de nenhum sistema.
 */
import type { PackageInput } from '@/core/packages/schema';

export function testPackage(overrides: Partial<PackageInput> = {}): PackageInput {
  return {
    format: 'mimir.package',
    formatVersion: 1,
    id: 'teste-base',
    name: 'Pacote de Teste',
    system: 'tormenta20',
    version: '1.0.0',
    origin: 'homebrew',
    description: 'Conteúdo fictício para testes.',
    sources: [{ id: 'manual-teste', title: 'Manual de Teste' }],
    categories: [
      { id: 'cat-a', name: 'Categoria A', order: 1 },
      { id: 'sub-a1', name: 'Subcategoria A1', parent: 'cat-a', order: 2 },
    ],
    entries: [
      {
        id: 'assunto-1',
        type: 'regra',
        title: 'Assunto Um',
        summary: 'Resumo fictício.',
        category: 'sub-a1',
        sections: [
          { id: 'descricao', title: 'Descrição', content: 'Texto **fictício**.', references: [{ source: 'manual-teste', page: 3 }] },
        ],
        mechanics: {
          requirements: [{ id: 'nivel-min', expr: 'nivel >= 2', message: 'Exige nível 2.' }],
          modifiers: [{ target: 'defesa', op: 'add', value: '1', source: 'Assunto Um' }],
        },
      },
      { id: 'assunto-2', type: 'regra', title: 'Assunto Dois', category: 'cat-a', sections: [] },
    ],
    rules: { formulas: { defesa: '10 + des' } },
    ...overrides,
  };
}
