# Fase 9

Ordem escolhida: **D → A → B**. Status: D, A e B concluídas.

## Proposta original

As fases 1 a 8 do plano original estão concluídas. Esta proposta reúne o que ficou registrado como lacuna em
`pendencias.md` e o que o uso real da mesa pede. **Nada aqui foi implementado** — falta escolher o escopo.

## Candidatos

### A. Fichas de Daggerheart
Adaptador de personagem para Daggerheart, no mesmo modelo do Tormenta20: criação guiada pelo pacote (classe,
subclasse, herança, comunidade, atributos), ficha com PV, fadiga, esperança, limiares e evasão, cartas de
domínio, armas/armadura e subir de nível.
- **Depende de:** capítulos de criação de personagem, classes e domínios transcritos no pacote (cap. 1–2 já
  estão; cartas de domínio e equipamento ainda não). As fórmulas e números vêm do pacote — não inventamos regra.
- **Destrava:** personagens de Daggerheart em campanhas e no combate com sincronização.
- **Feito:** `src/systems/daggerheart/character.ts` e `equipment.ts`; criador próprio (`DhCreatorPage`) com classe e
  subclasse, ancestralidade, comunidade, distribuição de atributos, armas/armadura do 1º patamar (lidas das
  tabelas do pacote), Experiências e cartas de domínio; ficha com Evasão, Proficiência, limiares, PV, PF,
  Esperança, PA, ataques (Proficiência × dado da arma, teste 2d12 + atributo) e bloco de Experiências. Os números
  ficam em `rules` do pacote (script do Obsidian, v0.2.0), cada um com o trecho do livro de onde veio. As cartas
  de domínio vêm do pacote (entradas `carta-dominio`, com domínio, nível, tipo e custo de troca) e o criador
  oferece as dos domínios da classe. Subir de nível (pacote v0.3.0, `src/systems/daggerheart/levelUp.ts`):
  conquistas do patamar, opções de avanço marcadas como no guia de classe (tabela `avancos` do pacote), limiares,
  carta de domínio do nível e troca opcional, aplicados de uma vez. Cartas na ficha (pacote v0.4.0,
  `src/systems/daggerheart/cards.ts`): mão e reserva, custo de troca, custos de Esperança/PF, usos por descanso,
  marcadores, situações e bônus das cartas aplicados.

### B. Progressão automática do Tormenta20
Aplicar as escolhas de progressão (`choices`) ao subir de nível, verificar pré-requisitos de poderes e somar
custo de aprimoramentos de magias.
- **Depende de:** `mechanics.requirements` preenchido no pacote (hoje os pré-requisitos estão só em texto).
- **Feito:** o script do Obsidian (v1.5.0) transforma "poder de <classe>" da tabela de cada classe em
  `choices`; o diálogo de subir de nível oferece os poderes do pacote (com o pré-requisito ao lado) ou um nome
  livre, já que os poderes de classe estão só no texto da classe. Pré-requisitos em texto (`preRequisitos`) são
  conferidos na ficha quando seguem formatos legíveis — atributo mínimo, "treinado em", nível de personagem ou
  de classe, posse de outro poder do pacote, com "ou"; o resto não é verificado. Magias com aprimoramentos
  "+N PM" abrem um diálogo para marcar os usados e somar o custo.
- **Depois (pacote v1.10.0):** crítico (margem e multiplicador), passos de dano pela Tabela 3-2, CD por
  atributo e das magias (atributo-chave da classe), resistências específicas e Duas Armas/Ambidestria
  calculados na ficha; na v1.11.0, ataques desarmados e armas naturais, formas do druida, Golpe Pessoal,
  armas adaptáveis/de arremesso e CD de venenos e por escola; na v1.12.0, habilidades fixas das classes (PM do
  atributo-chave, Instinto Selvagem, RD do bárbaro, Esquiva Sagaz, Autoconfiança, Duelo, Explorador, Aura e Égide
  Sagradas, capacidades de 20º nível) e custo das magias; na v1.13.0, escolhas permanentes (caminho, linhagens do
  feiticeiro, Caminho do Cavaleiro, Bênção da Justiça, Especialista), marcas de magia, deslocamentos especiais,
  tamanho e teste de manobra; na v1.14.0, usos com PM (botões com intensidade e rolagem), dano das magias e
  custo à metade depois dos aprimoramentos; na v1.15.0, dano sofrido (Evasão, Durão, RD por tipo, imunidade),
  CD calculada nos textos e Preciso/Sacrifício/Perto da Morte no Golpe Pessoal; na v1.16.0, ataque contra o alvo
  (Tabela 5-3, crítico, RD, efeitos do Golpe Pessoal) e o efeito dos usos dos poderes na ficha. Detalhes em `pendencias.md`.

### C. Material para os jogadores
Exportar uma "visão do jogador" autossuficiente (mapa público, fichas, handouts, resumo de sessões) como
arquivo para abrir no navegador de cada um, sem servidor. Mantém a decisão local-first (sem nuvem).
- **Não inclui:** tempo real entre dispositivos (exigiria servidor; fora do escopo do Mímir até agora).

### D. Acabamentos
Corte de imagem arrastando na prévia, limpeza de arquivos órfãos em Armazenamento, importador do Obsidian
com imagens e blocos de estatísticas de adversários/ambientes.

## Recomendação

**A + D (parcial)**: a mesa já joga Daggerheart e o pacote está sendo transcrito; as fichas são o maior ganho.
B depende de dados que o pacote ainda não tem; C pode vir depois que A existir.
