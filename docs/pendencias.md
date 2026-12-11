# Lacunas e especificações pendentes

## Depende de você (conteúdo)

- **Pacotes do Tormenta20**: nenhum conteúdo de regras foi incluído. Crie-os pelo armário ou importe JSON.
- **Fórmulas derivadas** (`defesa`, `pvMax`, `pmMax`, `deslocamento`, `carga`…): o adaptador só declara as
  chaves; as expressões devem vir do pacote básico.
- **Campos estruturados** de cada tipo: revise em `src/systems/tormenta20/adapter.ts` se cobrem o que você
  quer registrar (ex.: atributos de armas, círculos de magia).

## Fases

As oito fases planejadas estão implementadas. A fase 9 está em proposta: veja `docs/fase-9.md`.

## Especificações em aberto

- Fichas: só o Tormenta20 tem adaptador de fichas. Escolhas de origem (benefícios) e poderes por nível são
  marcadas manualmente na ficha; a verificação de requisitos de poderes depende de `mechanics.requirements`
  (o pacote convertido do Obsidian traz os pré-requisitos só como texto). Custo de aprimoramentos de magias
  não é somado automaticamente.
- Campanhas: um personagem fica em uma campanha por vez (para levá-lo a outra, transfira — é criada uma cópia).
- Geradores: listas de nomes, eventos, ganchos etc. não vêm prontas (não inventamos conteúdo); crie ou importe as
  suas. Geradores de tabela dependem das tabelas do pacote ("Tesouros" procura títulos com "tesouro";
  "Recompensas", riquezas/itens/poções/itens mágicos). "Artefatos" procura assuntos marcados como artefato.
- Encontros: o gerador sorteia criaturas por ND, tipo e etiqueta, sem cálculo de dificuldade do grupo
  (não há regra genérica confiável); "Iniciar combate" leva as criaturas sorteadas ao gerenciador.
- Combate: "Anterior" volta o turno, mas não devolve rodadas já descontadas dos efeitos (use o histórico para
  desfazer). Daggerheart não tem rolagem de iniciativa: o padrão é ordem livre. Sem mapa/VTT.
- Imagens: excluir uma imagem mantém o arquivo guardado (para desfazer); para liberar espaço use
  Configurações → Armazenamento → Arquivos sem uso.
  "Onde é usada" cobre mapas e retratos. Retratos antigos (enviados antes da biblioteca) continuam como cópia
  própria até serem trocados pelo seletor.
- Mapas: sem grade, tokens, névoa de guerra ou medição de distância (não é VTT). A "visão dos jogadores" é
  uma prévia na mesma tela — não há compartilhamento em tempo real com outros dispositivos.
- Combate: criaturas e NPCs entram com os valores do pacote/ficha (PV, PM, Defesa...); ataques e habilidades não
  são automatizados — consulte o assunto pelo link do nome.
- NPC gerado não recebe estatísticas: a ficha avançada é preenchida à mão ou copiada de uma ameaça do pacote.
- Vínculo com o original: só as notas são do registro vinculado; para editar o resto, desvincule (vira cópia).
- Efeitos de poderes do T20: poderes, raças e poderes de origem com bônus permanentes têm modificadores
  transcritos em `scripts/lib/t20-efeitos.mjs`; o Golem recebe a penalidade de armadura –2 nas perícias que a
  sofrem; o Suraggel aplica os bônus da variante escolhida; o Lefou escolhe as duas perícias no criador (contam
  como poderes da Tormenta). Poderes de classe com bônus permanentes também estão na tabela; "Aumento
  de Atributo" e "Etiqueta" pedem a escolha ao subir de nível. Bônus situacionais viram botões na ficha
  (`SITUACOES`, campo `situacoes` "chave|Rótulo|máximo|nível"): Fúria, Inspiração, Marca da Presa, Ataque
  Furtivo, Golpe Divino, Ataque Especial, Baluarte, Orgulho, Engenhosidade, estilos, manobras, posturas e
  similares; com máximo > 1 o botão tem intensidade (PM extras). A ficha também calcula, por arma, margem de
  ameaça e multiplicador (`critico.margem`/`critico.multiplicador`) e passos de dano (`dano.passo`, pela Tabela
  3-2 do pacote); CD por atributo e CD das magias (fórmula `cdEfeito`, atributo-chave da classe — o arcanista
  escolhe na ficha; alvo `cdMagia`); resistências específicas (`resistencias.<tipo>`); e Duas Armas/Ambidestria
  como botão (–2 no ataque, sem penalidade com os dois poderes; contexto `possui.<id_do_poder>`). Ataques
  sem arma vêm do campo `ataques` ("Nome|dano|crítico|tipo|natureza|condição"; o desarmado básico fica na
  perícia Luta; mesmo nome = vale o de maior dano médio): Briga do lutador, Estilo Desarmado, chifres, mordidas,
  patas e as armas naturais das formas do druida. Formas de animal são botões com intensidade (básica,
  aprimorada, superior), mudam atributos (`atributos.<id>`), Defesa, RD e Furtividade e escondem as armas
  (situação com a marca `semArmas`). Armas adaptáveis ganham linha de duas mãos; armas corpo a corpo com
  alcance ganham linha de arremesso; campos da arma (`arremesso`, `agil`, `funda`…) entram nas condições;
  modificadores de uma arma valem só para ela (Desbalanceada). Golpe Pessoal: efeitos com custo montados na
  ficha (`efeitosGolpe`, contexto `golpe.<efeito>`, mínimo 1 PM). CD dos venenos (Int + `cdVeneno`) e CD por
  escola (`cdMagia.<escola>`, escolha de Especialista em Escola ao subir de nível). Habilidades fixas de classe
  (efeitos na entrada da classe, com condição `niveis.<classe> >= N`): PM do atributo-chave (contexto
  `chave.<classe>`, o atributo escolhido na ficha) para arcanista, bardo, clérigo, druida e paladino; Instinto
  Selvagem, RD e Fúria Titânica do bárbaro; Esquiva Sagaz e Audácia do bucaneiro; Explorador do caçador
  (intensidade = aumentos de +2 no terreno); Duelo e Caminho do Cavaleiro (Bastião/Montaria como botões);
  Especialização em Armadura; Encontrar Fraqueza; Autoconfiança; Aura Sagrada, Égide Sagrada e Vingador
  Sagrado; Força da Natureza. Custo das magias: `custoMagia` e `custoMagia.<escola>` (reduções não somam, vale a
  maior; mínimo 1 PM) e `custoMagia.metade` (Alta Arcana, Artista Completo com Inspiração; arredonda para
  baixo) — Mestre em Escola pergunta a escola ao subir de nível; Alta Arcana não reduz magias divinas (contexto
  `magia.arcana/divina/universal`). Escolhas permanentes na ficha (campo `escolhasClasse`
  "chave|Rótulo|op:Rótulo,…|nível|condição|quantidade", contexto `escolha.<chave>_<opção>`, "@treinadas" = perícias
  treinadas): Caminho do arcanista (fixa o atributo-chave, `atributoChaveEscolha`), linhagem do feiticeiro e tipo
  de dano dracônico, Caminho do Cavaleiro, Bênção da Justiça, perícias de Especialista, benefício da Forma Veloz.
  Linhagens: Dracônica (Carisma nos PV, RD 5 / imunidade ao tipo, –1 PM nas magias marcadas do tipo), Feérica
  (treinado em Enganação via `periciasTreinadas`, CD +2 e –1 PM em encantamento/ilusão, Carisma +2) e Rubra
  (heranças contam como poderes da Tormenta via `contaComoTormenta`, –1 PM nas magias marcadas, +4 PM por poder
  da Tormenta). Marcas de magia (`marcasMagia`, contexto `magia.marca.<chave>`) são caixas em cada magia.
  Especialista e A Pessoa Certa para o Trabalho são botões. Deslocamentos especiais (`deslocamentos.voo/natacao/
  escalada`, vale o maior): goblin, sereia/tritão, Anfíbio, Asas Insetoides, Forma Veloz/Sorrateira, Vingador
  Sagrado. Tamanho da raça (Tabela 1-21) em Furtividade e no teste de manobra (fórmula `bonusManobra` + alvo
  `manobra`), e nas formas do druida; –2 da Forma Ágil com as duas armas é botão. Tudo o que o pacote declara
  (poderes, situações, escolhas, marcas, campos de arma) começa em zero, então condições funcionam também com
  "variável ausente = erro". Usos com PM (campo `usos` "chave|Rótulo|custo|nível|máximo|rolagem|condição|efeito",
  `n` = intensidade, `{expr}` na rolagem; efeito vazio gasta, "recupera" devolve, "temp" dá PM temporários) viram
  botões na ficha: Durão, Ataque Extra, Golpe Relâmpago, Resoluto, Bravura Final, Sorte de Nimb, Panache, Eclético,
  Mão da Divindade, Cura pelas Mãos, Palavras Afiadas, Gritar Ordens, Presença Aristocrática, PM temporários da
  Dracônica Superior e os poderes cujo texto diz "pode gastar … N PM" (o primeiro custo do texto). Magias com
  "XdY pontos de dano (de tipo)" na descrição ganham rolagem de dano (`danoMagia`; o primeiro dano do texto) e
  `magia.danoPorDado` (Dracônica Aprimorada, automática pelo tipo de dano ou pela marca). Custo à metade é
  aplicado depois dos aprimoramentos escolhidos (`finalSpellCost`). Sílfide: pairar 9m e voo 12m (botão). Dano
  sofrido (`src/systems/damage.ts`, a "Ordem" de Regras do Jogo): tipo de dano, teste de resistência (Evasão pelo
  alvo `evasao`: 1 zera ao passar em Reflexos, 2 também reduz à metade ao falhar), usos com efeito "metade" (Durão,
  cobra o PM junto), RD geral + do tipo, imunidade e perda de vida (ignora RD). "CD For", "CD Car"… nos textos
  dos efeitos do Golpe Pessoal e dos usos aparecem calculadas. Golpe Pessoal: Preciso rola 2d20 e fica com o
  maior, Sacrifício cobra os PV ao usar, Perto da Morte avisa acima de 1/4 dos PV (marcas no 6º campo de
  `efeitosGolpe`). Pacote v1.16.0: painel "Contra o alvo" (`src/systems/tormenta20/targeting.ts`): Defesa e RD
  de cada alvo, Tabela 5-3 (atacante caído/cego/elevado/flanqueando/invisível/ofuscado; alvo caído/cego/desprevenido,
  cobertura leve +5, camuflagem 20%/50% no d10), 20 natural acerta e 1 natural erra, crítico multiplica só os dados
  da arma (`critDice`), dano depois da RD. Golpe Pessoal: Distante (alcance um passo), Teleguiado, Penetrante,
  Impactante (1,5m a cada 10 de dano), Amplo (um teste contra cada alvo), Lento (ação completa), Ricocheteante (avisa
  sem arma de arremesso), Conjurador (escolhe a magia de até 2º círculo e soma o custo). Usos dos poderes (`USOS_PODER`
  no script): ligam a situação do bônus (Ímpeto, Espada Solar, Percepção Temporal, En Garde…), fazem o ataque extra
  com a linha escolhida, rolam de novo a última rolagem (Sortudo; Foco em Perícia fica com o melhor), viram opções do
  próximo ataque contra o alvo (Romper Resistências, Golpe de Raspão, Tornado de Dor, Trocação Tumultuosa, Cabeçada,
  Golpe Demolidor), RD do escudo contra um dano (Bloqueio com Escudo), metade do dano (Rolamento Defensivo,
  Zumbificar) e rolagens do texto. Ficam só com a descrição os usos sem número na ficha do personagem: ações
  adicionais, condições impostas a inimigos, auras, invocações, aliados (Comandar, Inspirar…) e o que depende do
  mestre (Busca Interior, Autoridade Feudal); Força Indomável soma o nível só em Atletismo (testes de atributo não
  têm alvo de modificador); Poder Oculto rola 1d6 e o jogador liga o atributo sorteado.
- Progressão do T20: `choices` de poder oferecem os poderes da classe (e os outros poderes do pacote) ao subir de
  nível." Poderes adicionados direto no bloco de habilidades (fora do subir de nível) não perguntam atributo/perícia. Pré-requisitos fora dos formatos legíveis não são verificados.
- Daggerheart: fichas de personagem com os números de `rules` do pacote. Cartas de domínio vêm do pacote
  (`carta-dominio`); a ficha separa mão (5) e reserva, aplica os bônus transcritos em `scripts/lib/dh-cartas.mjs`
  (condições de domínio na mão, situação, armadura e escolha da carta) e oferece os custos lidos do texto. Bônus
  para aliados, contra um alvo ou de uma rolagem só ficam no texto. Subir de nível aplica as conquistas
  do patamar (Experiência nova, marcações de atributos apagadas), as opções de avanço da tabela `avancos` do pacote
  (espaços por patamar; proficiência e multiclasse gastam as duas escolhas; subclasse e multiclasse se cortam), a
  carta do nível e a troca opcional. Ancestralidade Mista no criador: duas ancestralidades, o nome que o
  personagem usa (vai para a história e para o nome da ancestralidade) e as habilidades (a primeira de uma e a
  segunda da outra) como habilidades da ficha; `choices['dh.ancestralidadeMista']` guarda as duas; as marcações ficam em `choices` (`dh.avancos.<patamar>`,
  `dh.atributosMarcados`, `dh.subclasse`, `dh.multiclasse`). Multiclasse não soma nível à classe nova: grava a
  classe, o domínio (cartas até a metade do nível, arredondada para cima) e a carta fundamental como habilidades;
  sem armadura equipada
  os limiares mostram só o nível (a regra para personagem sem armadura não está no pacote). Os rótulos dos campos ("Patamar", "Pontos de fadiga", "Limiares de dano"…) devem ser
  conferidos com a edição em português usada. O script do Obsidian converte as imagens de "0 - Sumario/Images" (WebP, até
  1000 px) e lê as fichas de adversários/ambientes no formato do "Modelo de formatação (DeepSeek)" — a linha
  `*Patamar N Tipo*` marca a ficha. Fichas escritas fora desse formato ficam só como texto. Ferramentas do mestre usam "Adversário" e "Patamar" no lugar de "Ameaça" e "ND".
- Idioma: somente pt-BR.
- Biblioteca Documental: sem OCR (por decisão do documento mestre); PDFs escaneados não têm texto pesquisável.
  Exportar "para PDF" usa a impressão do navegador (Imprimir → Salvar como PDF). DOCX/ODT são exibidos de forma
  estruturada (sem fidelidade de paginação do Word/LibreOffice). PDFs protegidos por senha não são abertos.
