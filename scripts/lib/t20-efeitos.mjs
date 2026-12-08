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
  bucaneiro: [add('defesa', 'min(atributos.car, nivel)', 'not(equipamento.armaduraPesada)')], // Insolência: soma Carisma na Defesa (limitado pelo nível), não com armadura pesada
  cacador: pericias(['sobrevivencia'], 2), // Rastreador: +2 em Sobrevivência
  'poder-guerreiro-arqueiro': [add('dano', 'min(atributos.sab, nivel)', 'arma.distancia')], // arma à distância: soma Sabedoria no dano (limitado pelo nível)
  'poder-cacador-arqueiro': [add('dano', 'min(atributos.sab, nivel)', 'arma.distancia')],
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
/**
 * Poderes com escolha feita ao recebê-los (o diálogo de subir de nível pergunta):
 * "Aumento de Atributo" (+1 em um atributo) e "+2 em Diplomacia ou Nobreza" (Etiqueta).
 */
export const ESCOLHAS_PODER = {
  'poder-cavaleiro-etiqueta': { escolhaPericias: ['diplomacia', 'nobreza'], bonusEscolhaPericia: 2 },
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
const RES = ['fortitude', 'reflexos', 'vontade'];
const sit = (situacoes, modifiers) => ({ situacoes, modifiers });

export const SITUACOES = {
  // ---- Habilidades de classe
  // Fúria: +2 em ataque e dano corpo a corpo; a cada cinco níveis, +1 PM para +1.
  barbaro: sit(['furia|Fúria|floor(niveis.barbaro / 5) + 1|1'], [add('ataque', '1 + situacao.furia', melee('furia')), add('dano', '1 + situacao.furia', melee('furia'))]),
  // Inspiração: +1 em testes de perícia; a cada quatro níveis, +2 PM para +1.
  bardo: sit(['inspiracao|Inspiração|floor(niveis.bardo / 4) + 1|1'], [add('pericias.*', 'situacao.inspiracao', on('inspiracao'))]),
  // Marca da Presa: +1d4 no dano; com PM extras, segue a tabela (1d8, 1d12, 2d8, 2d10).
  cacador: sit(['marca|Marca da Presa|floor(niveis.cacador / 4) + 1|1'], [
    add('dano.d4', 'if(situacao.marca == 1, 1, 0)', on('marca')),
    add('dano.d8', 'if(situacao.marca == 2, 1, if(situacao.marca == 4, 2, 0))', on('marca')),
    add('dano.d12', 'if(situacao.marca == 3, 1, 0)', on('marca')),
    add('dano.d10', 'if(situacao.marca == 5, 2, 0)', on('marca')),
  ]),
  // Ataque Furtivo: 1d6 extra; +1d6 a cada dois níveis.
  ladino: sit(['furtivo|Ataque furtivo|1|1'], [add('dano.d6', 'floor((niveis.ladino + 1) / 2)', on('furtivo'))]),
  // Golpe Divino: soma Carisma no ataque e +1d8 no dano corpo a corpo; a cada quatro níveis, +1 PM para +1d8.
  paladino: sit(['golpeDivino|Golpe Divino|floor(niveis.paladino / 4) + 1|1'], [add('ataque', 'atributos.car', melee('golpeDivino')), add('dano.d8', 'situacao.golpeDivino', melee('golpeDivino'))]),
  // Ataque Especial: +4 no ataque ou no dano; a cada quatro níveis, +1 PM para +4.
  guerreiro: sit(['especialAtaque|Ataque Especial (ataque)|floor(niveis.guerreiro / 4) + 1|1', 'especialDano|Ataque Especial (dano)|floor(niveis.guerreiro / 4) + 1|1'], [
    add('ataque', '4 * situacao.especialAtaque', on('especialAtaque')),
    add('dano', '4 * situacao.especialDano', on('especialDano')),
  ]),
  // Baluarte: +2 na Defesa e nos testes de resistência; a cada quatro níveis, +1 PM para +2.
  cavaleiro: sit(['baluarte|Baluarte|floor(niveis.cavaleiro / 4) + 1|1'], [add('defesa', '2 * situacao.baluarte', on('baluarte')), ...pericias(RES, '2 * situacao.baluarte', on('baluarte'))]),
  // Orgulho: para cada PM gasto (limitado pelo Carisma), +2 no teste de perícia.
  nobre: sit(['orgulho|Orgulho (PM)|max(1, atributos.car)|1'], [add('pericias.*', '2 * situacao.orgulho', on('orgulho'))]),
  // Engenhosidade: soma Inteligência no teste de perícia (não em ataques) — montado no script sem Luta e Pontaria.

  // ---- Poderes gerais
  'poder-estilo-de-duas-maos': sit(['duasMaos|Arma de duas mãos'], [add('dano', 5, melee('duasMaos'))]),
  'poder-estilo-de-uma-arma': sit(['umaArma|Uma arma, mão livre'], [add('defesa', 2, on('umaArma')), add('ataque', 2, melee('umaArma'))]),
  'poder-estilo-de-arma-longa': sit(['armaLonga|Arma alongada'], [add('ataque', 2, on('armaLonga'))]),
  'poder-foco-em-arma': sit(['focoArma|Arma do Foco em Arma'], [add('ataque', 2, on('focoArma'))]),
  'poder-estilo-de-disparo': sit(['disparo|Arma de disparo'], [add('dano', 'atributos.des', on('disparo'))]),
  'poder-estilo-de-arremesso': sit(['arremesso|Arma de arremesso'], [add('dano', 2, on('arremesso'))]),
  'poder-ataque-poderoso': sit(['ataquePoderoso|Ataque Poderoso'], [add('ataque', -2, melee('ataquePoderoso')), add('dano', 5, melee('ataquePoderoso'))]),
  'poder-combate-defensivo': sit(['combateDefensivo|Combate Defensivo'], [add('ataque', -2, on('combateDefensivo')), add('defesa', 5, on('combateDefensivo'))]),
  'poder-derrubar-aprimorado': sit(['derrubar|Derrubando'], [add('ataque', 2, on('derrubar'))]),
  'poder-desarmar-aprimorado': sit(['desarmar|Desarmando'], [add('ataque', 2, on('desarmar'))]),
  'poder-quebrar-aprimorado': sit(['quebrar|Quebrando'], [add('ataque', 2, on('quebrar'))]),
  'poder-finta-aprimorada': sit(['fintar|Fintando'], pericias(['enganacao'], 2, on('fintar'))),
  'poder-mira-apurada': sit(['mirar|Mirando'], [add('ataque', 2, 'situacao.mirar > 0 and arma.distancia')]),
  'poder-lobo-solitario': sit(['loboSolitario|Sem aliados em alcance curto'], [add('pericias.*', 1, on('loboSolitario')), add('defesa', 1, on('loboSolitario'))]),
  'poder-torcida': sit(['torcida|Torcida a favor'], [add('pericias.*', 2, on('torcida')), add('defesa', 2, on('torcida'))]),
  'poder-armas-da-ambicao': sit(['ambicao|Arma proficiente'], [add('ataque', 1, on('ambicao'))]),
  'poder-furia-divina': sit(['furiaDivina|Fúria Divina'], [add('ataque', 2, melee('furiaDivina')), add('dano', 2, melee('furiaDivina'))]),
  'poder-empunhadura-rubra': sit(['empunhaduraRubra|Empunhadura Rubra'], pericias(['luta'], TORMENTA, on('empunhaduraRubra'))),
  'poder-visco-rubro': sit(['viscoRubro|Visco Rubro'], [add('dano', TORMENTA, melee('viscoRubro'))]),

  // ---- Poderes de classe
  'poder-barbaro-sangue-dos-inimigos': sit(['sangueInimigos|Sangue dos Inimigos (acúmulos)|nivel'], [
    add('ataque', 'situacao.sangueInimigos', 'situacao.sangueInimigos > 0 and situacao.furia > 0'),
    add('dano', 'situacao.sangueInimigos', 'situacao.sangueInimigos > 0 and situacao.furia > 0'),
  ]),
  'poder-bucaneiro-ataque-acrobatico': sit(['ataqueAcrobatico|Ataque acrobático'], [add('ataque', 2, on('ataqueAcrobatico')), add('dano', 2, on('ataqueAcrobatico'))]),
  'poder-bucaneiro-en-garde': sit(['enGarde|En Garde (arma leve/ágil)'], [add('defesa', 2, on('enGarde'))]),
  'poder-bucaneiro-esgrimista': sit(['esgrimaBuc|Arma leve ou ágil'], [add('dano', 'min(atributos.int, nivel)', melee('esgrimaBuc'))]),
  'poder-guerreiro-esgrimista': sit(['esgrimaGue|Arma leve ou ágil'], [add('dano', 'min(atributos.int, nivel)', melee('esgrimaGue'))]),
  'poder-bucaneiro-pistoleiro': sit(['armaFogo|Arma de fogo'], [add('dano', 2, on('armaFogo'))]),
  'poder-guerreiro-especializacao-em-arma': sit(['especializacao|Arma especializada'], [add('dano', 2, on('especializacao'))]),
  'poder-guerreiro-valentao': sit(['valentaoGue|Alvo caído, desprevenido, flanqueado ou indefeso'], [add('ataque', 2, on('valentaoGue')), add('dano', 2, on('valentaoGue'))]),
  'poder-lutador-valentao': sit(['valentaoLut|Alvo caído, desprevenido, flanqueado ou indefeso'], [add('ataque', 2, on('valentaoLut')), add('dano', 2, on('valentaoLut'))]),
  'poder-cacador-escaramuca': sit(['escaramuca|Escaramuça (moveu 6m+)'], [add('defesa', 2, on('escaramuca')), ...pericias(['reflexos'], 2, on('escaramuca')), add('dano.d8', 1, on('escaramuca'))]),
  // Escaramuça Superior: os bônus aumentam para +5 e +1d12.
  'poder-cacador-escaramuca-superior': sit([], [add('defesa', 3, on('escaramuca')), ...pericias(['reflexos'], 3, on('escaramuca')), add('dano.d8', -1, on('escaramuca')), add('dano.d12', 1, on('escaramuca'))]),
  // Muralha Intransponível: +1 na Defesa e Reflexos; +1 a cada 2 PM adicionais (limite de PM = nível).
  'poder-cavaleiro-postura-de-combate-muralha-intransponivel': sit(['muralha|Muralha Intransponível|max(1, floor((nivel - 2) / 2) + 1)'], [add('defesa', 'situacao.muralha', on('muralha')), ...pericias(['reflexos'], 'situacao.muralha', on('muralha'))]),
  'poder-cavaleiro-postura-de-combate-ariete-implacavel': sit(['ariete|Aríete Implacável (investida)|max(1, floor((nivel - 2) / 2) + 1)'], [add('ataque', '1 + situacao.ariete', on('ariete'))]),
  'poder-cavaleiro-postura-de-combate-torre-inabalavel': sit(['torreInabalavel|Torre Inabalável'], [add('defesa', 'atributos.con', on('torreInabalavel'))]),
  'poder-cavaleiro-torre-armada': sit(['torreArmada|Torre Armada (inimigo marcado)'], [add('dano', 5, on('torreArmada'))]),
  'poder-paladino-julgamento-divino-vindicacao': sit(['vindicacao|Vindicação (inimigo escolhido)'], [add('ataque', 1, on('vindicacao')), add('dano.d8', 1, on('vindicacao'))]),
  'poder-clerigo-missa-chamado-as-armas': sit(['missaArmas|Missa: Chamado às Armas'], [add('ataque', 1, on('missaArmas')), add('dano', 1, on('missaArmas'))]),
  'poder-clerigo-missa-escudo-divino': sit(['missaEscudo|Missa: Escudo Divino'], [add('defesa', 1, on('missaEscudo')), ...pericias(RES, 1, on('missaEscudo'))]),
  // Até o fim da cena: +3m de deslocamento e +5 em Acrobacia e Atletismo.
  'poder-ladino-fuga-formidavel': sit(['fuga|Fuga Formidável'], [add('deslocamento', 3, on('fuga')), ...pericias(['acrobacia', 'atletismo'], 5, on('fuga'))]),
};
