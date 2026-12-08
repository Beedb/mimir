/**
 * Efeitos numéricos de poderes e raças do Tormenta20, transcritos um a um do texto
 * de cada assunto (a frase de origem está no comentário). Só entram efeitos
 * permanentes ou com condição que a ficha sabe avaliar (armadura pesada, número
 * de poderes da Tormenta). Bônus situacionais ("contra medo", "para fintar",
 * "até o fim da cena") ficam de fora: continuam só no texto.
 *
 * Alvos: derivados da ficha (defesa, pvMax, pmMax, deslocamento) ou "pericias.<id>".
 */
const add = (target, value, condition) => ({ target, op: 'add', value: String(value), ...(condition ? { condition } : {}) });
const pericias = (ids, value, condition) => ids.map((id) => add(`pericias.${id}`, value, condition));
// "Este bônus aumenta em +1 para cada dois outros poderes da Tormenta que você possui."
const TORMENTA = '1 + floor((poderes.tormenta - 1) / 2)';

export const EFEITOS = {
  // ---- Poderes de combate e destino
  'poder-esquiva': [add('defesa', 2), ...pericias(['reflexos'], 2)], // +2 na Defesa e Reflexos
  'poder-encouracado': [add('defesa', 2, 'equipamento.armaduraPesada')], // usando armadura pesada, +2 na Defesa
  'poder-inexpugnavel': pericias(['fortitude', 'reflexos', 'vontade'], 2, 'equipamento.armaduraPesada'), // armadura pesada, +2 em testes de resistência
  'poder-saque-rapido': pericias(['iniciativa'], 2), // +2 em Iniciativa
  'poder-vitalidade': [add('pvMax', 'nivel'), ...pericias(['fortitude'], 2)], // +1 PV por nível e +2 em Fortitude
  'poder-vontade-de-ferro': [add('pmMax', 'floor(nivel / 2)'), ...pericias(['vontade'], 2)], // +1 PM a cada dois níveis e +2 em Vontade
  'poder-atletico': [add('deslocamento', 3), ...pericias(['atletismo'], 2)], // +2 em Atletismo e +3m de deslocamento
  'poder-investigador': [...pericias(['investigacao'], 2), add('pericias.intuicao', 'atributos.int')], // +2 em Investigação e soma Int em Intuição
  'poder-sentidos-agucados': pericias(['percepcao'], 2), // +2 em Percepção
  // ---- Poderes concedidos
  'poder-bencao-do-mana': [add('pmMax', 'floor((nivel + 1) / 2)')], // +1 PM a cada nível ímpar
  'poder-compreender-os-ermos': pericias(['sobrevivencia'], 2), // +2 em Sobrevivência
  'poder-escamas-draconicas': [add('defesa', 2), ...pericias(['fortitude'], 2)], // +2 na Defesa e em Fortitude
  'poder-golpista-divino': pericias(['enganacao', 'jogatina', 'ladinagem'], 2),
  'poder-mente-analitica': pericias(['intuicao', 'investigacao', 'vontade'], 2),
  'poder-mente-vazia': pericias(['iniciativa', 'percepcao', 'vontade'], 2),
  'poder-talento-artistico': pericias(['acrobacia', 'atuacao', 'diplomacia'], 2),
  // ---- Poderes da Tormenta (+1, mais +1 a cada dois outros poderes da Tormenta)
  'poder-antenas': pericias(['iniciativa', 'percepcao', 'vontade'], TORMENTA),
  'poder-articulacoes-flexiveis': pericias(['acrobacia', 'furtividade', 'reflexos'], TORMENTA),
  'poder-carapaca': [add('defesa', TORMENTA)],
  'poder-maos-membranosas': pericias(['atletismo', 'fortitude'], TORMENTA),
  'poder-olhos-vermelhos': pericias(['intimidacao'], TORMENTA),
  // ---- Raças
  anao: [add('pvMax', 'nivel + 2')], // +3 PV no 1º nível e +1 por nível seguinte
  elfo: [add('pmMax', 'nivel'), ...pericias(['misticismo', 'percepcao'], 2)], // +1 PM por nível; +2 em Misticismo e Percepção
  goblin: pericias(['fortitude'], 2), // +2 em Fortitude
  hynne: pericias(['enganacao'], 2), // +2 em Enganação
  minotauro: [add('defesa', 1)], // +1 na Defesa
  // Suraggel: variante escolhida na criação (0 = Aggelus, 1 = Sulfure, na ordem do texto de atributos).
  suraggel: [
    ...pericias(['diplomacia', 'intuicao'], 2, 'raca.variante == 0'), // Luz Sagrada (Aggelus): +2 em Diplomacia e Intuição
    ...pericias(['enganacao', 'furtividade'], 2, 'raca.variante == 1'), // Sombras Profanas (Sulfure): +2 em Enganação e Furtividade
  ],
  // Golem: montado no script a partir das perícias com penalidade de armadura.
  // ---- Poderes de origem (só os bônus sem condição)
  'poder-origem-atletico-e-esforcado': pericias(['atletismo', 'fortitude'], 2), // +2 em testes de Atletismo e Fortitude
  'poder-origem-dom-artistico': pericias(['atuacao'], 2), // +2 em testes de Atuação
  'poder-origem-detetive': pericias(['investigacao'], 2), // +2 em testes de Investigação
  'poder-origem-vida-rustica': pericias(['sobrevivencia'], 2), // +2 em testes de Sobrevivência
  'poder-origem-esse-cheiro': pericias(['fortitude'], 2), // +2 em Fortitude
};

/**
 * Escolhas de raça gravadas como campos: Lefou (Deformidade) — "+2 em duas perícias a sua escolha.
 * Cada um desses bônus conta como um poder da Tormenta".
 */
export const ESCOLHAS_RACA = {
  lefou: { periciasEscolha: 2, bonusPericiasEscolha: 2, fontePericiasEscolha: 'Deformidade', escolhaContaComoTormenta: true },
};
