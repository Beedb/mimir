/**
 * Efeitos das cartas de domínio do Daggerheart, transcritos um a um do texto de
 * cada carta (a frase de origem está no comentário). Só entram números que a
 * ficha sabe aplicar; o resto continua no texto da carta.
 *
 * Alvos: "atributos.<id>", "evasao", "proficiencia", "limiarMaior", "limiarGrave",
 * "armaduraMax", "pvMax", "fadigaMax", "ataque" (testes de ataque), "dano"
 * (rolagens de dano), "proficienciaDano" (Proficiência só nas rolagens de dano) e
 * "conjuracao" (testes de conjuração).
 * Condições: "dominio.<id>" (cartas do domínio na mão), "situacao.<chave>" (ligada
 * na ficha), "escolha.<chave>" (opção marcada na carta) e "equipamento.temArmadura".
 *
 * Campos: situacoes ("chave|Rótulo"), escolhas ("chave|Rótulo") com escolhasQtd,
 * permanente (vale também na reserva), reservaPermanente (vai para a reserva de vez
 * depois de escolhida), foraDoLimite (não conta para as 5 cartas da mão),
 * marcadores (a carta guarda marcadores ou um dado) e experiencias (bônus nas
 * Experiências, "+3 em uma ou +2 em duas").
 */
const add = (target, value, condition) => ({ target, op: 'add', value: String(value), ...(condition ? { condition } : {}) });
const DOM = (d) => `dominio.${d} >= 4`;
const SIT = (k) => `situacao.${k} > 0`;
const ATTRS = ['agi', 'for', 'acu', 'ins', 'pre', 'con'];

export const CARD_EFFECTS = {
  // "Se 4 ou mais cartas de domínio na sua mão pertencerem ao domínio Arcano […] Bônus de +1 em testes de conjuração"
  'dom-arcano': { modifiers: [add('conjuracao', 1, DOM('arcano'))] },
  // "Uma vez por descanso, você pode se concentrar totalmente em um alvo […] recebendo um bônus de +1 em sua Proficiência."
  'concentracao-mortal': { situacoes: ['concentracao_mortal|Concentração Mortal'], modifiers: [add('proficiencia', 1, SIT('concentracao_mortal'))] },
  // "Você recebe um bônus de +2 nos seus limiares de dano enquanto estiver usando armadura."
  'armadura-fortificada': {
    modifiers: [add('limiarMaior', 2, 'equipamento.temArmadura'), add('limiarGrave', 2, 'equipamento.temArmadura')],
  },
  // "Ao escolher esta carta, receba dois destes benefícios permanentemente: 1 PF adicional; 1 PV adicional;
  // Bônus de +2 em seus limiares de dano. Em seguida, coloque esta carta na sua reserva permanentemente."
  vitalidade: {
    permanente: true,
    reservaPermanente: true,
    escolhasQtd: 2,
    escolhas: ['pf|1 PF adicional', 'pv|1 PV adicional', 'limiares|+2 nos limiares de dano'],
    modifiers: [
      add('fadigaMax', 1, 'escolha.pf > 0'),
      add('pvMax', 1, 'escolha.pv > 0'),
      add('limiarMaior', 2, 'escolha.limiares > 0'),
      add('limiarGrave', 2, 'escolha.limiares > 0'),
    ],
  },
  // "Se 4 ou mais cartas […] domínio da Lâmina […] Bônus de +2 em testes de ataque; Bônus de +4 no seu limiar de dano grave."
  'dom-da-lamina': { modifiers: [add('ataque', 2, DOM('lamina')), add('limiarGrave', 4, DOM('lamina'))] },
  // "Enquanto estiver Em Frenesi, você não pode usar PA, ganha um bônus de +10 em rolagens de dano e um bônus de +8
  // no seu limiar de dano grave."
  frenesi: { situacoes: ['frenesi|Em Frenesi'], modifiers: [add('dano', 10, SIT('frenesi')), add('limiarGrave', 8, SIT('frenesi'))] },
  // "Se 4 ou mais cartas […] domínio da Falange […] Bônus de +1 na Agilidade"
  'dom-da-falange': { modifiers: [add('atributos.agi', 1, DOM('falange'))] },
  // "Para cada marcador nesta carta, você recebe um bônus de +5 na rolagem de dano do próximo ataque que você acertar."
  'jamais-esquecido': { marcadores: true },
  // "Receba um bônus permanente de +2 em duas de suas Experiências, ou +3 em apenas uma.
  // Em seguida, coloque esta carta na sua reserva permanentemente."
  'mestre-do-oficio': { reservaPermanente: true, experiencias: true },
  // "Esta carta não conta para o limite de 5 cartas de domínio na sua mão e não pode ser colocada na reserva."
  notoriedade: { foraDoLimite: true },
  // "Enquanto estiver na penumbra ou na escuridão, você recebe um bônus de +1 na Evasão"
  'cacador-sombrio': { situacoes: ['penumbra|Na penumbra ou escuridão'], modifiers: [add('evasao', 1, SIT('penumbra'))] },
  // "Ao encontrar os alvos rastreados dessa forma, você recebe um bônus de +1 na Evasão contra elas."
  'rastreador-talentoso': { situacoes: ['alvos_rastreados|Contra alvos rastreados'], modifiers: [add('evasao', 1, SIT('alvos_rastreados'))] },
  // "Quando todos seus Pontos de Fadiga estiverem marcados, você ganha um bônus de +1 na Proficiência para rolagens de dano."
  'voz-da-razao': { modifiers: [add('proficienciaDano', 1, 'fadiga.livres <= 0')] },
  // "Se 4 ou mais cartas […] domínio da Sabedoria […] Enquanto estiver em um ambiente natural, você ganha um bônus de
  // +2 em testes de conjuração"
  'dom-da-sabedoria': {
    situacoes: ['ambiente_natural|Em ambiente natural'],
    modifiers: [add('conjuracao', 2, `${DOM('sabedoria')} and ${SIT('ambiente_natural')}`)],
  },
  // "coloque 1d6 nesta carta, com o 1 virado para cima. Enquanto o Dado de Aspecto Selvagem estiver ativo, você soma
  // seu valor a todos seus testes."
  'aspecto-selvagem': { marcadores: true },
  // "coloque uma quantidade de marcadores nesta carta igual ao número de cartas do domínio da Sabedoria na sua mão e
  // reserva. […] receber um bônus de +1 por marcador."
  'santuario-selvagem': { marcadores: true },
  // "Se 4 ou mais cartas […] domínio do Esplendor […] Um bônus de +3 no seu limiar de dano grave"
  'dom-do-esplendor': { modifiers: [add('limiarGrave', 3, DOM('esplendor'))] },
  // "Você recebe um bônus de +1 na Armadura enquanto estiver usando armadura."
  armeiro: { modifiers: [add('armaduraMax', 1, 'equipamento.temArmadura')] },
  // "Se 4 ou mais cartas […] domínio do Valor […] Bônus de +1 na Armadura"
  'dom-do-valor': { modifiers: [add('armaduraMax', 1, DOM('valor'))] },
  // "marque 3 Pontos de Fadiga para testar os limites de seu corpo. Você recebe um bônus de +2 em todos os atributos
  // até seu próximo descanso."
  'testar-os-limites': {
    situacoes: ['testar_os_limites|Testando os limites'],
    modifiers: ATTRS.map((a) => add(`atributos.${a}`, 2, SIT('testar_os_limites'))),
  },
};

const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, três: 3 };
const n = (s) => Number(s) || NUM[s.toLowerCase()] || 0;

/**
 * Custos lidos do texto da carta: "gaste N Pontos de Esperança" e "marque N Pontos de
 * Fadiga" / "marque N PF" (valores distintos, na ordem em que aparecem). "Qualquer
 * quantidade" fica de fora, e também o que outra criatura marca ("o alvo deve marcar").
 */
export function cardCosts(text) {
  const out = [];
  const push = (k, v) => v > 0 && !out.includes(`${k}|${v}`) && out.push(`${k}|${v}`);
  for (const m of text.matchAll(/gast(?:e|ar)\s+(\d+|uma?|dois|duas|tr[eê]s)\s+Pontos?\s+de\s+Esperan/gi)) push('esperanca', n(m[1]));
  for (const m of text.matchAll(/(?:marcar|marque)\s+(\d+|uma?|dois|duas|tr[eê]s)\s+(?:Pontos?\s+de\s+Fadiga|PF\b)/gi)) {
    // "o alvo deve marcar", "os força a marcar": quem marca é outra criatura.
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    if (/(alvo|ele|adversários) devem? $|Imobilizado e deve $|forç\S* a $|alvos?(?: \S+)? a $|\b(?:o|os) força a $/i.test(before)) continue;
    push('fadiga', n(m[1]));
  }
  return out;
}

/** "Uma vez por descanso" / "Uma vez por descanso longo", quando a carta tem. */
export function cardPerRest(text) {
  const m = text.match(/uma vez por (descanso longo|descanso)/i);
  return m ? m[1].toLowerCase() : undefined;
}
