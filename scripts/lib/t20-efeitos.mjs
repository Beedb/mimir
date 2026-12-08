/**
 * Efeitos numéricos de poderes e raças do Tormenta20, transcritos um a um do texto
 * de cada assunto (a frase de origem está no comentário). Só entram efeitos
 * permanentes ou com condição que a ficha sabe avaliar (armadura pesada, número
 * de poderes da Tormenta). Bônus situacionais ("contra medo", "para fintar",
 * "até o fim da cena") ficam de fora: continuam só no texto.
 *
 * Alvos: derivados da ficha (defesa, pvMax, pmMax, deslocamento) ou "pericias.<id>";
 * por arma: "ataque", "dano", "dano.dN" (dados extras), "dano.passo" (Tabela 3-2),
 * "critico.margem" e "critico.multiplicador", "dano.dados" (dados a mais do mesmo tipo);
 * "resistencias.<tipo>" (bônus em testes de resistência contra o tipo de efeito; "rd" é
 * redução de dano), "cdMagia" / "cdMagia.<escola>" (CD para resistir às magias),
 * "cdVeneno" (CD dos venenos que o personagem aplica) e "atributos.<id>".
 * Condições por arma: arma.distancia, arremesso, disparo, desarmado, natural, leve,
 * agil, fogo e os demais campos verdadeiro/falso da arma.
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
  hynne: [...pericias(['enganacao'], 2), add('dano.passo', 1, 'arma.arremesso or arma.funda')], // +2 em Enganação; Arremessador: funda ou arma de arremesso, dano um passo maior
  minotauro: [add('defesa', 1)], // +1 na Defesa
  // ---- Poderes de classe (só os permanentes ou com condição que a ficha avalia)
  'poder-arcanista-poder-magico': [add('pmMax', 'niveis.arcanista')], // +1 PM por nível de arcanista
  'poder-barbaro-furia-da-savana': [add('deslocamento', 3)], // deslocamento aumenta em +3m
  'poder-barbaro-pele-de-ferro': [add('defesa', 4, 'not(equipamento.armaduraPesada)')], // +4 na Defesa sem armadura pesada
  'poder-barbaro-pele-de-aco': [add('defesa', 4, 'not(equipamento.armaduraPesada)')], // o bônus de Pele de Ferro aumenta para +8
  'poder-barbaro-totem-espiritual': [add('pmMax', 'atributos.sab')], // soma Sabedoria nos PM
  'poder-bucaneiro-pernas-do-mar': pericias(['acrobacia', 'atletismo'], 2), // +2 em Acrobacia e Atletismo
  'poder-bucaneiro-presenca-paralisante': [add('pericias.iniciativa', 'atributos.car')], // soma Carisma em Iniciativa
  'poder-cacador-elo-com-a-natureza': [add('pmMax', 'atributos.sab')], // soma Sabedoria nos PM
  'poder-cavaleiro-escudeiro': [add('dano', 1), add('defesa', 1, 'equipamento.armadura > 0')], // armas +1 de dano; armadura +1 na Defesa
  'poder-cavaleiro-pajem': pericias(['diplomacia'], 2), // +2 em Diplomacia
  'poder-druida-forca-dos-penhascos': pericias(['fortitude'], 2),
  'poder-druida-liberdade-da-pradaria': pericias(['reflexos'], 2),
  'poder-druida-tranquilidade-dos-lagos': pericias(['vontade'], 2),
  'poder-ladino-gatuno': pericias(['atletismo'], 2),
  'poder-ladino-mente-criminosa': pericias(['ladinagem', 'furtividade'], 'atributos.int'), // soma Inteligência em Ladinagem e Furtividade
  'poder-ladino-sombra': pericias(['furtividade'], 2),
  'poder-lutador-bracos-calejados': [add('defesa', 'min(atributos.for, nivel)', 'equipamento.armadura == 0')], // sem armadura, soma Força na Defesa (limitado pelo nível)
  'poder-lutador-sarado': [add('pvMax', 'atributos.for'), add('pericias.fortitude', 'atributos.for')], // soma Força nos PV e em Fortitude
  'poder-nobre-voz-poderosa': pericias(['diplomacia', 'intimidacao'], 2),
  // ---- Habilidades de classe permanentes (1º nível)
  bucaneiro: [
    add('defesa', 'min(atributos.car, nivel)', 'not(equipamento.armaduraPesada)'), // Insolência: soma Carisma na Defesa (limitado pelo nível), não com armadura pesada
    // Esquiva Sagaz (3º): +1 na Defesa e em Reflexos, +1 a cada quatro níveis; não de armadura pesada.
    add('defesa', '1 + floor((niveis.bucaneiro - 3) / 4)', 'niveis.bucaneiro >= 3 and not(equipamento.armaduraPesada)'),
    add('pericias.reflexos', '1 + floor((niveis.bucaneiro - 3) / 4)', 'niveis.bucaneiro >= 3 and not(equipamento.armaduraPesada)'),
  ],
  cacador: pericias(['sobrevivencia'], 2), // Rastreador: +2 em Sobrevivência
  'poder-guerreiro-arqueiro': [add('dano', 'min(atributos.sab, nivel)', 'arma.distancia')], // arma à distância: soma Sabedoria no dano (limitado pelo nível)
  'poder-cacador-arqueiro': [add('dano', 'min(atributos.sab, nivel)', 'arma.distancia')],
  // Suraggel: variante escolhida na criação (0 = Aggelus, 1 = Sulfure, na ordem do texto de atributos).
  suraggel: [
    ...pericias(['diplomacia', 'intuicao'], 2, 'raca.variante == 0'), // Luz Sagrada (Aggelus): +2 em Diplomacia e Intuição
    ...pericias(['enganacao', 'furtividade'], 2, 'raca.variante == 1'), // Sombras Profanas (Sulfure): +2 em Enganação e Furtividade
  ],
  // ---- Resistências específicas ("resistência a X +N" / "+N em testes de resistência contra X")
  lefou: [add('resistencias.tormenta', 5)], // Cria da Tormenta: +5 contra efeitos de lefeu e da Tormenta
  medusa: [add('resistencias.veneno', 5)], // Natureza Venenosa: resistência a veneno +5
  'poder-barbaro-supersticao': [add('resistencias.magia', 5)], // resistência a magia +5
  'poder-lutador-convencido': [add('resistencias.medo', 5), add('resistencias.mental', 5)], // resistência a medo e mental +5
  'poder-afinidade-com-a-tormenta': [add('resistencias.tormenta', 10)], // +10 contra efeitos da Tormenta
  'poder-rejeicao-divina': [add('resistencias.magiaDivina', 5)], // resistência a magia divina +5
  'poder-sangue-ofidico': [add('resistencias.veneno', 5)], // resistência a veneno +5
  'poder-mente-aberrante': [add('resistencias.mental', TORMENTA)], // resistência a efeitos mentais +1, +1 a cada dois outros poderes da Tormenta
  'poder-ladino-saqueador-de-tumbas': [add('resistencias.armadilhas', 5)], // +5 em testes de resistência contra armadilhas
  'poder-origem-coracao-heroico': [add('resistencias.medo', 2)], // +2 em testes de resistência contra medo
  'poder-origem-estoico': [add('resistencias.medo', 2), add('resistencias.danoPsiquico', 2)], // +2 contra medo e dano psíquico
  // ---- Crítico, passo de dano e CD
  'poder-barbaro-critico-brutal': [add('critico.multiplicador', 1, 'not(arma.distancia) or arma.arremesso')], // +1 no multiplicador com armas corpo a corpo e de arremesso
  guerreiro: [add('dano.passo', 1, 'niveis.guerreiro >= 20')], // Campeão (20º nível): o dano de todos os ataques aumenta em um passo
  // ---- Venenos: "a CD para resistir aos seus venenos aumenta em +N"
  'poder-ladino-veneno-potente': [add('cdVeneno', 5)],
  'poder-sangue-ofidico': [add('resistencias.veneno', 5), add('cdVeneno', 2)],
  'poder-veneficio': [add('cdVeneno', 2)],
  'poder-druida-coracao-da-selva': [add('cdVeneno', 2)],
  // ---- Ataques desarmados e armas naturais
  // Lutador — Casca Grossa: Con na Defesa (limitada pelo nível, sem armadura pesada); +1 no 7º nível e a cada quatro.
  // Golpe Cruel (5º): margem de ameaça desarmada +1. Golpe Violento (9º): multiplicador desarmado +1.
  lutador: [
    add('defesa', 'min(atributos.con, nivel)', 'niveis.lutador >= 3 and not(equipamento.armaduraPesada)'),
    add('defesa', 'floor((niveis.lutador - 3) / 4)', 'niveis.lutador >= 7'),
    add('critico.margem', 1, 'arma.desarmado and niveis.lutador >= 5'),
    add('critico.multiplicador', 1, 'arma.desarmado and niveis.lutador >= 9'),
  ],
  'poder-lutador-trincado': [add('dano', 'atributos.con', 'arma.desarmado')], // soma Constituição no dano desarmado
  // Corpo Aberrante: dano desarmado um passo maior, mais um a cada quatro outros poderes da Tormenta.
  'poder-corpo-aberrante': [add('dano.passo', '1 + floor((poderes.tormenta - 1) / 4)', 'arma.desarmado')],
  'poder-druida-presas-afiadas': [add('critico.margem', 2, 'arma.natural')], // margem das armas naturais +2
  // Estilos ligados ao tipo da arma (antes eram botões).
  'poder-estilo-de-disparo': [add('dano', 'atributos.des', 'arma.disparo')], // arma de disparo: soma Destreza no dano
  'poder-estilo-de-arremesso': [add('dano', 2, 'arma.arremesso'), add('ataque', 2, 'arma.arremesso and possui.poder_saque_rapido > 0')], // +2 no dano; com Saque Rápido, +2 no ataque
  'poder-bucaneiro-pistoleiro': [add('dano', 2, 'arma.fogo')], // +2 no dano com armas de fogo
  'poder-bucaneiro-esgrimista': [add('dano', 'min(atributos.int, nivel)', 'not(arma.distancia) and (arma.leve or arma.agil)')], // arma corpo a corpo leve ou ágil: Int no dano (limitado pelo nível)
  'poder-guerreiro-esgrimista': [add('dano', 'min(atributos.int, nivel)', 'not(arma.distancia) and (arma.leve or arma.agil)')],
  // Golpe Pessoal: os efeitos escolhidos ficam em golpe.<chave> (só no ataque do golpe).
  'poder-guerreiro-golpe-pessoal': [
    add('dano.dados', 'golpe.brutal', 'golpe.brutal > 0'), // Brutal: um dado extra de dano do mesmo tipo
    add('critico.multiplicador', 'golpe.destruidor', 'golpe.destruidor > 0'), // Destruidor: multiplicador +1
    add('critico.margem', 'if(golpe.letal >= 2, 5, 2 * golpe.letal)', 'golpe.letal > 0'), // Letal: margem +2 (duas vezes: +5)
    add('dano.d6', '2 * golpe.elemental', 'golpe.elemental > 0'), // Elemental: +2d6 por escolha
  ],
  'poder-arcanista-fortalecimento-arcano': [add('cdMagia', 'if(niveis.arcanista >= 13, 2, 1)')], // CD +1; +2 se lança magias de 4º círculo (13º nível)
  // Golem: montado no script a partir das perícias com penalidade de armadura.
  // ---- Habilidades fixas de classe
  // Magias: "você soma seu atributo-chave no seu total de PM" (arcanista: o atributo do Caminho).
  // Alta Arcana (20º): custo das magias arcanas reduzido à metade.
  arcanista: [add('pmMax', 'chave.arcanista'), add('custoMagia.metade', 1, 'niveis.arcanista >= 20')],
  // Artista Completo (20º): sob efeito da Inspiração, custo das habilidades de bardo (incluindo magias) à metade.
  bardo: [add('pmMax', 'atributos.car'), add('custoMagia.metade', 1, 'niveis.bardo >= 20 and situacao.inspiracao > 0')],
  clerigo: [add('pmMax', 'atributos.sab')],
  // Força da Natureza (20º): magias custam –2 PM e CD +2; dobram (–4 PM, +4) em terrenos naturais.
  druida: [
    add('pmMax', 'atributos.sab'),
    add('cdMagia', 'if(situacao.terrenoNatural > 0, 4, 2)', 'niveis.druida >= 20'),
    add('custoMagia', 'if(situacao.terrenoNatural > 0, -4, -2)', 'niveis.druida >= 20'),
  ],
  // Abençoado: "soma seu Carisma no seu total de pontos de mana no 1º nível".
  paladino: [add('pmMax', 'atributos.car')],
  // Instinto Selvagem (3º): +1 em dano, Percepção e Reflexos; +1 a cada seis níveis.
  // Redução de Dano (5º): RD 2, +2 a cada três níveis, até RD 10.
  barbaro: [
    add('dano', '1 + floor((niveis.barbaro - 3) / 6)', 'niveis.barbaro >= 3'),
    ...pericias(['percepcao', 'reflexos'], '1 + floor((niveis.barbaro - 3) / 6)', 'niveis.barbaro >= 3'),
    add('resistencias.rd', 'min(10, 2 + 2 * floor((niveis.barbaro - 5) / 3))', 'niveis.barbaro >= 5'),
  ],
  // Autoconfiança: Carisma em vez de Destreza na Defesa (sem atributo com armadura pesada).
  nobre: [add('defesa', 'max(0, atributos.car - atributos.des)', 'not(equipamento.armaduraPesada)')],
  // Especialização em Armadura: redução de dano 5 usando armadura pesada.
  'poder-cavaleiro-especializacao-em-armadura': [add('resistencias.rd', 5, 'equipamento.armaduraPesada')],
  'poder-guerreiro-especializacao-em-armadura': [add('resistencias.rd', 5, 'equipamento.armaduraPesada')],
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
/**
 * Poderes com escolha feita ao recebê-los (o diálogo de subir de nível pergunta):
 * "Aumento de Atributo" (+1 em um atributo) e "+2 em Diplomacia ou Nobreza" (Etiqueta).
 */
export const ESCOLHAS_PODER = {
  'poder-cavaleiro-etiqueta': { escolhaPericias: ['diplomacia', 'nobreza'], bonusEscolhaPericia: 2 },
  // Especialista em Escola: "Escolha uma escola de magia. A CD para resistir a suas magias dessa escola aumenta em +2."
  'poder-arcanista-especialista-em-escola': {
    escolhaOpcoes: ['abjuracao|Abjuração', 'adivinhacao|Adivinhação', 'convocacao|Convocação', 'encantamento|Encantamento', 'evocacao|Evocação', 'ilusao|Ilusão', 'necromancia|Necromancia', 'transmutacao|Transmutação'],
    escolhaAlvo: 'cdMagia.{}',
    escolhaValor: '2',
    escolhaRotulo: 'Escola',
  },
  // Mestre em Escola: "Escolha uma escola de magia. O custo para lançar magias dessa escola diminui em –1 PM."
  'poder-arcanista-mestre-em-escola': {
    escolhaOpcoes: ['abjuracao|Abjuração', 'adivinhacao|Adivinhação', 'convocacao|Convocação', 'encantamento|Encantamento', 'evocacao|Evocação', 'ilusao|Ilusão', 'necromancia|Necromancia', 'transmutacao|Transmutação'],
    escolhaAlvo: 'custoMagia.{}',
    escolhaValor: '-1',
    escolhaRotulo: 'Escola',
  },
};
export const AUMENTO_ATRIBUTO = /-aumento-de-atributo$/; // "Você recebe +1 em um atributo."

export const ESCOLHAS_RACA = {
  lefou: { periciasEscolha: 2, bonusPericiasEscolha: 2, fontePericiasEscolha: 'Deformidade', escolhaContaComoTormenta: true },
};

/**
 * Bônus situacionais: viram botões na ficha. Cada situação é "chave|Rótulo|máximo|nível mínimo";
 * com máximo > 1 o botão tem intensidade (ex.: PM extras gastos para aumentar o bônus).
 * Os modificadores usam situacao.<chave> (0 = desligada). "Corpo a corpo" usa not(arma.distancia).
 */
const on = (k) => `situacao.${k} > 0`;
const melee = (k) => `situacao.${k} > 0 and not(arma.distancia)`;
const empunhada = (k) => `${melee(k)} and not(arma.desarmado) and not(arma.natural)`;
const desarmado = (k) => `situacao.${k} > 0 and arma.desarmado`;
const RES = ['fortitude', 'reflexos', 'vontade'];
const sit = (situacoes, modifiers) => ({ situacoes, modifiers });
const marcaDados = (cond) => [
  add('dano.d4', 'if(situacao.marca == 1, 1, 0)', cond),
  add('dano.d8', 'if(situacao.marca == 2, 1, if(situacao.marca == 4, 2, 0))', cond),
  add('dano.d12', 'if(situacao.marca == 3, 1, 0)', cond),
  add('dano.d10', 'if(situacao.marca == 5, 2, 0)', cond),
];
// Formas do druida e o valor por intensidade (básica, aprimorada, superior).
const FORMAS = [['formaAgil', 'Forma Ágil'], ['formaFeroz', 'Forma Feroz'], ['formaResistente', 'Forma Resistente'], ['formaSorrateira', 'Forma Sorrateira'], ['formaVeloz', 'Forma Veloz']];
const TIER_MAX = '1 + possui.poder_druida_forma_selvagem_aprimorada + possui.poder_druida_forma_selvagem_superior';
const tier = (k, target, a, b, c) => (a === b && b === c && a === 0 ? [] : [add(target, `if(situacao.${k} >= 3, ${c}, if(situacao.${k} == 2, ${b}, ${a}))`, on(k))]);
// Duas armas: "sofre –2 em todos os testes de ataque"; com Estilo de Duas Armas e Ambidestria, sem penalidade.
const DUAS = 'duasArmas|Duas armas (agredir)';

export const SITUACOES = {
  // ---- Habilidades de classe
  // Fúria: +2 em ataque e dano corpo a corpo; a cada cinco níveis, +1 PM para +1.
  // Fúria Titânica (20º): o bônus da Fúria é dobrado.
  barbaro: sit(['furia|Fúria|floor(niveis.barbaro / 5) + 1|1'], [
    add('ataque', 'if(niveis.barbaro >= 20, 2, 1) * (1 + situacao.furia)', melee('furia')),
    add('dano', 'if(niveis.barbaro >= 20, 2, 1) * (1 + situacao.furia)', melee('furia')),
  ]),
  // Inspiração: +1 em testes de perícia; a cada quatro níveis, +2 PM para +1.
  bardo: sit(['inspiracao|Inspiração|floor(niveis.bardo / 4) + 1|1'], [add('pericias.*', 'situacao.inspiracao', on('inspiracao'))]),
  // Marca da Presa: +1d4 no dano; com PM extras, segue a tabela (1d8, 1d12, 2d8, 2d10).
  // Mestre Caçador (20º nível): pode pagar 5 PM para +2 na margem de ameaça contra a criatura marcada.
  // Explorador (3º): no terreno escolhido, soma Sabedoria (mínimo +1) na Defesa e em Acrobacia, Atletismo, Furtividade,
  // Percepção e Sobrevivência; a cada quatro níveis pode aumentar o bônus de um terreno em +2 (a intensidade conta isso).
  cacador: sit(['marca|Marca da Presa|floor(niveis.cacador / 4) + 1|1', 'mestreCacador|Mestre Caçador (5 PM)|1|20', 'explorador|Explorador (terreno escolhido)|1 + floor((niveis.cacador - 3) / 4)|3'], [
    ...marcaDados(on('marca')),
    add('defesa', 'max(1, atributos.sab) + 2 * (situacao.explorador - 1)', on('explorador')),
    ...pericias(['acrobacia', 'atletismo', 'furtividade', 'percepcao', 'sobrevivencia'], 'max(1, atributos.sab) + 2 * (situacao.explorador - 1)', on('explorador')),
    add('critico.margem', 2, 'situacao.mestreCacador > 0 and situacao.marca > 0'),
  ]),
  // Ataque Furtivo: 1d6 extra; +1d6 a cada dois níveis.
  ladino: sit(['furtivo|Ataque furtivo|1|1'], [add('dano.d6', 'floor((niveis.ladino + 1) / 2)', on('furtivo'))]),
  // Golpe Divino: soma Carisma no ataque e +1d8 no dano corpo a corpo; a cada quatro níveis, +1 PM para +1d8.
  // Aura Sagrada (3º): soma Carisma nos testes de resistência. Égide Sagrada (Bênção da Justiça, 5º): Carisma na Defesa.
  // Vingador Sagrado (20º): redução de dano 20 e o Golpe Divino causa mais dois dados de dano.
  paladino: sit(['golpeDivino|Golpe Divino|floor(niveis.paladino / 4) + 1|1', 'auraSagrada|Aura Sagrada|1|3', 'egide|Égide Sagrada|1|5', 'vingador|Vingador Sagrado|1|20'], [
    add('ataque', 'atributos.car', melee('golpeDivino')),
    add('dano.d8', 'situacao.golpeDivino + if(situacao.vingador > 0, 2, 0)', melee('golpeDivino')),
    ...pericias(RES, 'atributos.car', on('auraSagrada')),
    add('defesa', 'atributos.car', on('egide')),
    add('resistencias.rd', 20, on('vingador')),
  ]),
  // Ataque Especial: +4 no ataque ou no dano; a cada quatro níveis, +1 PM para +4.
  guerreiro: sit(['especialAtaque|Ataque Especial (ataque)|floor(niveis.guerreiro / 4) + 1|1', 'especialDano|Ataque Especial (dano)|floor(niveis.guerreiro / 4) + 1|1'], [
    add('ataque', '4 * situacao.especialAtaque', on('especialAtaque')),
    add('dano', '4 * situacao.especialDano', on('especialDano')),
  ]),
  // Baluarte: +2 na Defesa e nos testes de resistência; a cada quatro níveis, +1 PM para +2.
  // Duelo (2º): +2 em ataque e dano contra o oponente escolhido; a cada cinco níveis, +1 PM para +1.
  // Caminho do Cavaleiro (5º): Bastião (RD 5 de armadura pesada) ou Montaria (+5 em Adestramento e Cavalgar com o cavalo).
  cavaleiro: sit(['baluarte|Baluarte|floor(niveis.cavaleiro / 4) + 1|1', 'duelo|Duelo (oponente escolhido)|floor(niveis.cavaleiro / 5) + 1|2', 'bastiao|Caminho: Bastião|1|5', 'montaria|Caminho: Montaria (com o cavalo)|1|5'], [
    add('defesa', '2 * situacao.baluarte', on('baluarte')),
    ...pericias(RES, '2 * situacao.baluarte', on('baluarte')),
    add('ataque', '1 + situacao.duelo', on('duelo')),
    add('dano', '1 + situacao.duelo', on('duelo')),
    add('resistencias.rd', 5, 'situacao.bastiao > 0 and equipamento.armaduraPesada'),
    ...pericias(['adestramento', 'cavalgar'], 5, on('montaria')),
  ]),
  // Força da Natureza (20º): os bônus dobram em terrenos naturais (efeito na entrada da classe).
  druida: sit(['terrenoNatural|Em terreno natural|1|20'], []),
  // Orgulho: para cada PM gasto (limitado pelo Carisma), +2 no teste de perícia.
  nobre: sit(['orgulho|Orgulho (PM)|max(1, atributos.car)|1'], [add('pericias.*', '2 * situacao.orgulho', on('orgulho'))]),
  // Engenhosidade: soma Inteligência no teste de perícia (não em ataques) — montado no script sem Luta e Pontaria.

  // ---- Poderes gerais
  'poder-estilo-de-duas-maos': sit(['duasMaos|Arma de duas mãos'], [add('dano', 5, melee('duasMaos'))]),
  // Ataque Preciso: arma corpo a corpo numa mão e nada na outra, +2 na margem de ameaça e +1 no multiplicador.
  'poder-ataque-preciso': sit(['umaArma|Uma arma, mão livre'], [add('critico.margem', 2, empunhada('umaArma')), add('critico.multiplicador', 1, empunhada('umaArma'))]),
  'poder-estilo-de-duas-armas': sit([DUAS], [add('ataque', -2, 'situacao.duasArmas > 0 and possui.poder_guerreiro_ambidestria + possui.poder_cacador_ambidestria == 0')]),
  'poder-guerreiro-ambidestria': sit([DUAS], [add('ataque', -2, 'situacao.duasArmas > 0 and possui.poder_estilo_de_duas_armas == 0')]),
  'poder-cacador-ambidestria': sit([DUAS], [add('ataque', -2, 'situacao.duasArmas > 0 and possui.poder_estilo_de_duas_armas + possui.poder_guerreiro_ambidestria == 0')]),
  'poder-estilo-de-uma-arma': sit(['umaArma|Uma arma, mão livre'], [add('defesa', 2, on('umaArma')), add('ataque', 2, empunhada('umaArma'))]), // exceto ataques desarmados
  'poder-estilo-de-arma-longa': sit(['armaLonga|Arma alongada'], [add('ataque', 2, on('armaLonga'))]),
  'poder-foco-em-arma': sit(['focoArma|Arma do Foco em Arma'], [add('ataque', 2, on('focoArma'))]),
  'poder-ataque-poderoso': sit(['ataquePoderoso|Ataque Poderoso'], [add('ataque', -2, melee('ataquePoderoso')), add('dano', 5, melee('ataquePoderoso'))]),
  'poder-combate-defensivo': sit(['combateDefensivo|Combate Defensivo'], [add('ataque', -2, on('combateDefensivo')), add('defesa', 5, on('combateDefensivo'))]),
  'poder-derrubar-aprimorado': sit(['derrubar|Derrubando'], [add('ataque', 2, on('derrubar'))]),
  'poder-desarmar-aprimorado': sit(['desarmar|Desarmando'], [add('ataque', 2, on('desarmar'))]),
  'poder-quebrar-aprimorado': sit(['quebrar|Quebrando'], [add('ataque', 2, on('quebrar'))]),
  'poder-finta-aprimorada': sit(['fintar|Fintando'], pericias(['enganacao'], 2, on('fintar'))),
  'poder-mira-apurada': sit(['mirar|Mirando'], [add('ataque', 2, 'situacao.mirar > 0 and arma.distancia'), add('critico.margem', 2, 'situacao.mirar > 0 and arma.distancia')]),
  'poder-lobo-solitario': sit(['loboSolitario|Sem aliados em alcance curto'], [add('pericias.*', 1, on('loboSolitario')), add('defesa', 1, on('loboSolitario'))]),
  'poder-torcida': sit(['torcida|Torcida a favor'], [add('pericias.*', 2, on('torcida')), add('defesa', 2, on('torcida'))]),
  'poder-armas-da-ambicao': sit(['ambicao|Arma proficiente'], [add('ataque', 1, on('ambicao')), add('critico.margem', 1, on('ambicao'))]),
  'poder-arsenal-das-profundezas': sit(['arsenal|Azagaia, lança ou tridente'], [add('dano', 2, on('arsenal')), add('critico.multiplicador', 1, on('arsenal'))]),
  // Katana: +1 na margem de ameaça se for proficiente em armas marciais.
  'poder-tradicao-de-lin-wu': sit(['katana|Katana'], [add('critico.margem', 1, on('katana'))]),
  'poder-espada-justiceira': sit(['espadaJusticeira|Espada Justiceira'], [add('dano.passo', 1, melee('espadaJusticeira'))]),
  // Armamento Aberrante: o dano aumenta em um passo para cada dois outros poderes da Tormenta.
  'poder-armamento-aberrante': sit(['armamentoAberrante|Arma aberrante'], [add('dano.passo', 'floor((poderes.tormenta - 1) / 2)', on('armamentoAberrante'))]),
  'poder-furia-divina': sit(['furiaDivina|Fúria Divina'], [add('ataque', 2, melee('furiaDivina')), add('dano', 2, melee('furiaDivina'))]),
  'poder-empunhadura-rubra': sit(['empunhaduraRubra|Empunhadura Rubra'], pericias(['luta'], TORMENTA, on('empunhaduraRubra'))),
  'poder-visco-rubro': sit(['viscoRubro|Visco Rubro'], [add('dano', TORMENTA, melee('viscoRubro'))]),

  // ---- Poderes de classe
  'poder-barbaro-sangue-dos-inimigos': sit(['sangueInimigos|Sangue dos Inimigos (acúmulos)|nivel'], [
    add('ataque', 'situacao.sangueInimigos', 'situacao.sangueInimigos > 0 and situacao.furia > 0'),
    add('dano', 'situacao.sangueInimigos', 'situacao.sangueInimigos > 0 and situacao.furia > 0'),
  ]),
  'poder-bucaneiro-ataque-acrobatico': sit(['ataqueAcrobatico|Ataque acrobático'], [add('ataque', 2, on('ataqueAcrobatico')), add('dano', 2, on('ataqueAcrobatico'))]),
  'poder-bucaneiro-en-garde': sit(['enGarde|En Garde (arma leve/ágil)'], [add('defesa', 2, on('enGarde')), add('critico.margem', 2, melee('enGarde'))]),
  'poder-bucaneiro-bravata-imprudente': sit(['bravata|Bravata cumprida'], [add('ataque', 2, on('bravata')), add('critico.margem', 2, on('bravata'))]),
  'poder-bucaneiro-touche': sit(['touche|Touché (2 PM)'], [add('dano.passo', 1, melee('touche')), add('critico.margem', 5, melee('touche'))]),
  'poder-bucaneiro-abusar-dos-fracos': sit(['alvoComMedo|Alvo sob efeito de medo'], [add('dano.passo', 1, on('alvoComMedo'))]),
  'poder-bucaneiro-grudar-o-cano': sit(['grudarCano|Arma de fogo em alvo adjacente'], [add('dano.passo', 1, 'situacao.grudarCano > 0 and arma.distancia')]),
  'poder-guerreiro-especializacao-em-arma': sit(['especializacao|Arma especializada'], [add('dano', 2, on('especializacao'))]),
  // Mestre em Arma: com a arma escolhida (a mesma da Especialização), dano um passo maior.
  'poder-guerreiro-mestre-em-arma': sit(['especializacao|Arma especializada'], [add('dano.passo', 1, on('especializacao'))]),
  'poder-guerreiro-valentao': sit(['valentaoGue|Alvo caído, desprevenido, flanqueado ou indefeso'], [add('ataque', 2, on('valentaoGue')), add('dano', 2, on('valentaoGue'))]),
  'poder-lutador-valentao': sit(['valentaoLut|Alvo caído, desprevenido, flanqueado ou indefeso'], [add('ataque', 2, on('valentaoLut')), add('dano', 2, on('valentaoLut'))]),
  // Ponto Fraco: +2 na margem de ameaça contra a criatura marcada; dobra com Inimigo.
  'poder-cacador-ponto-fraco': sit([], [add('critico.margem', 'if(situacao.inimigo > 0, 4, 2)', on('marca'))]),
  // Inimigo de (Criatura): dobra os dados de bônus da Marca da Presa contra o tipo escolhido.
  'poder-cacador-inimigo-de-criatura': sit(['inimigo|Alvo do tipo do Inimigo'], marcaDados('situacao.marca > 0 and situacao.inimigo > 0')),
  // ---- Lutador (ataques desarmados)
  'poder-lutador-ate-acertar': sit(['ateAcertar|Até Acertar (erros seguidos)|10'], [add('ataque', '2 * situacao.ateAcertar', desarmado('ateAcertar')), add('dano', '2 * situacao.ateAcertar', desarmado('ateAcertar'))]),
  // Golpe Imprudente: um dado de dano extra do mesmo tipo e –5 na Defesa.
  'poder-lutador-golpe-imprudente': sit(['golpeImprudente|Golpe Imprudente'], [add('dano.dados', 1, desarmado('golpeImprudente')), add('defesa', -5, on('golpeImprudente'))]),
  'poder-lutador-chave': sit(['agarrando|Agarrando (manobra para dano)'], [add('dano.passo', 1, desarmado('agarrando'))]),
  // ---- Formas de animal (equipamento desaparece: a ficha esconde os ataques com armas)
  // Forma Selvagem: intensidade 1 = básica, 2 = aprimorada, 3 = superior (conforme os poderes possuídos).
  'poder-druida-forma-selvagem': sit(FORMAS.map(([k, l]) => `${k}|${l}|${TIER_MAX}|0|semArmas`), [
    ...tier('formaAgil', 'atributos.des', 2, 4, 6), ...tier('formaAgil', 'deslocamento', 0, 3, 6), ...tier('formaAgil', 'pericias.furtividade', 0, -2, -2),
    ...tier('formaFeroz', 'atributos.for', 3, 5, 10), ...tier('formaFeroz', 'defesa', 2, 4, 6), ...tier('formaFeroz', 'pericias.furtividade', 0, -2, -5),
    ...tier('formaResistente', 'defesa', 5, 8, 10), ...tier('formaResistente', 'resistencias.rd', 5, 8, 10), ...tier('formaResistente', 'atributos.for', 0, 3, 5), ...tier('formaResistente', 'pericias.furtividade', 0, -2, -5),
    ...tier('formaSorrateira', 'atributos.des', 2, 4, 6), ...tier('formaSorrateira', 'pericias.furtividade', 2, 5, 5),
    ...tier('formaVeloz', 'atributos.des', 2, 4, 6),
  ]),
  // Forma de Macaco: tamanho Minúsculo (+5 em Furtividade); o equipamento desaparece.
  'poder-forma-de-macaco': sit(['formaMacaco|Forma de Macaco|1|0|semArmas'], pericias(['furtividade'], 5, on('formaMacaco'))),
  'poder-cacador-escaramuca': sit(['escaramuca|Escaramuça (moveu 6m+)'], [add('defesa', 2, on('escaramuca')), ...pericias(['reflexos'], 2, on('escaramuca')), add('dano.d8', 1, on('escaramuca'))]),
  // Escaramuça Superior: os bônus aumentam para +5 e +1d12.
  'poder-cacador-escaramuca-superior': sit([], [add('defesa', 3, on('escaramuca')), ...pericias(['reflexos'], 3, on('escaramuca')), add('dano.d8', -1, on('escaramuca')), add('dano.d12', 1, on('escaramuca'))]),
  // Muralha Intransponível: +1 na Defesa e Reflexos; +1 a cada 2 PM adicionais (limite de PM = nível).
  'poder-cavaleiro-postura-de-combate-muralha-intransponivel': sit(['muralha|Muralha Intransponível|max(1, floor((nivel - 2) / 2) + 1)'], [add('defesa', 'situacao.muralha', on('muralha')), ...pericias(['reflexos'], 'situacao.muralha', on('muralha'))]),
  'poder-cavaleiro-postura-de-combate-ariete-implacavel': sit(['ariete|Aríete Implacável (investida)|max(1, floor((nivel - 2) / 2) + 1)'], [add('ataque', '1 + situacao.ariete', on('ariete'))]),
  'poder-cavaleiro-postura-de-combate-torre-inabalavel': sit(['torreInabalavel|Torre Inabalável'], [add('defesa', 'atributos.con', on('torreInabalavel'))]),
  'poder-cavaleiro-torre-armada': sit(['torreArmada|Torre Armada (inimigo marcado)'], [add('dano', 5, on('torreArmada'))]),
  'poder-clerigo-abencoar-arma': sit(['armaAbencoada|Arma abençoada'], [add('dano.passo', 1, on('armaAbencoada'))]),
  'poder-inventor-ferreiro': sit(['armaPropria|Arma feita por você'], [add('dano.passo', 1, melee('armaPropria'))]),
  'poder-inventor-cano-raiado': sit(['armaPropria|Arma feita por você'], [add('critico.margem', 1, 'situacao.armaPropria > 0 and arma.distancia')]),
  'poder-arcanista-magia-pungente': sit(['magiaPungente|Magia Pungente (1 PM)'], [add('cdMagia', 2, on('magiaPungente'))]),
  'poder-paladino-julgamento-divino-vindicacao': sit(['vindicacao|Vindicação (inimigo escolhido)'], [add('ataque', 1, on('vindicacao')), add('dano.d8', 1, on('vindicacao'))]),
  'poder-clerigo-missa-chamado-as-armas': sit(['missaArmas|Missa: Chamado às Armas'], [add('ataque', 1, on('missaArmas')), add('dano', 1, on('missaArmas'))]),
  'poder-clerigo-missa-escudo-divino': sit(['missaEscudo|Missa: Escudo Divino'], [add('defesa', 1, on('missaEscudo')), ...pericias(RES, 1, on('missaEscudo'))]),
  // Até o fim da cena: +3m de deslocamento e +5 em Acrobacia e Atletismo.
  'poder-ladino-fuga-formidavel': sit(['fuga|Fuga Formidável'], [add('deslocamento', 3, on('fuga')), ...pericias(['acrobacia', 'atletismo'], 5, on('fuga'))]),
};

/** "Esta arma é ágil/adaptável…": campos da arma (o texto vem da descrição; estes não estão em adjetivos). */
export const ARMAS = {
  'arma-azagaia': { arremesso: true }, // "própria para arremesso"
  'arma-rede': { arremesso: true },
  'arma-funda': { funda: true, forcaNoDano: true }, // "você aplica sua Força a rolagens de dano com uma funda"
};

/**
 * Ataques que não vêm de armas do inventário: "Nome|dano|crítico|tipo|natureza|condição".
 * Mesmo nome = a mesma arma; vale a de maior dano médio entre as que se aplicam.
 * O ataque desarmado básico fica na perícia Luta (todo personagem a tem).
 */
const naturalForma = (k, l, dados) => dados.map((d, i) => `Arma natural (${l})|${d}|${k === 'formaAgil' ? '19' : 'x2'}|—|natural|situacao.${k} ${dados.length === 1 ? '> 0' : i === 2 ? '>= 3' : `== ${i + 1}`}`);
export const ATAQUES = {
  // "Um ataque desarmado ... causa dano de impacto não letal (1d3 ...)".
  luta: ['Ataque desarmado|1d3|x2|Impacto (não letal)|desarmado|'],
  // Briga: 1d6, 1d8 (5º), 1d10 (9º), 2d6 (13º), 2d8 (17º); Dono da Rua (20º): 2d10.
  lutador: [
    'Ataque desarmado|1d6|x2|Impacto|desarmado|',
    'Ataque desarmado|1d8|x2|Impacto|desarmado|niveis.lutador >= 5',
    'Ataque desarmado|1d10|x2|Impacto|desarmado|niveis.lutador >= 9',
    'Ataque desarmado|2d6|x2|Impacto|desarmado|niveis.lutador >= 13',
    'Ataque desarmado|2d8|x2|Impacto|desarmado|niveis.lutador >= 17',
    'Ataque desarmado|2d10|x2|Impacto|desarmado|niveis.lutador >= 20',
  ],
  'poder-estilo-desarmado': ['Ataque desarmado|1d6|x2|Impacto|desarmado|'], // ataques desarmados causam 1d6
  minotauro: ['Chifres|1d6|x2|Perfuração|natural|'],
  trog: ['Mordida|1d6|x2|Perfuração|natural|'],
  'poder-presas-primordiais': ['Mordida|1d6|x2|Perfuração|natural|'],
  'poder-dentes-afiados': ['Mordida|1d4|x2|Corte|natural|'],
  'poder-membros-extras': ['Patas insetoides (2)|1d4|x2|Corte|natural|'],
  'poder-druida-forma-selvagem': [
    ...naturalForma('formaAgil', 'forma ágil, 2', ['1d6', '1d8', '1d10']),
    ...naturalForma('formaFeroz', 'forma feroz', ['1d8', '2d6', '4d6']),
    ...naturalForma('formaResistente', 'forma resistente', ['1d6', '1d8', '2d6']),
    ...naturalForma('formaSorrateira', 'forma sorrateira', ['1d4']),
    ...naturalForma('formaVeloz', 'forma veloz', ['1d6']),
  ],
};
