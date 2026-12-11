# Relatório do projeto Mímir

Situação em 10/12/2026.

O Mímir é um app pessoal para mesas de RPG. Ele roda no navegador, guarda tudo no próprio aparelho (IndexedDB),
funciona offline e não pede conta. Está publicado em https://beedb.github.io/mimir/ pelo GitHub Pages, que
publica a cada push na `main`.

Tecnologia: React 19, TypeScript, Vite, Dexie (IndexedDB), Zod, pdf.js e mammoth. O app é um PWA que avisa
quando sai versão nova ("Atualizar agora").

## O que já foi feito

### Base do app (fases 1 a 8)

| Área | O que tem |
|---|---|
| Início | Saudação e sumário das áreas |
| Pacotes | Importar, instalar e gerenciar pacotes de regras (`.json`, formato `mimir.package` v1) |
| Biblioteca de Regras | Busca e leitura de classes, raças, poderes, magias, adversários, cartas etc. com sumário |
| Personagens | Criador guiado e ficha calculada para Tormenta20 e Daggerheart |
| Campanhas | Campanhas, sessões e personagens vinculados |
| NPCs | Cadastro de NPCs, geração e vínculo com o original |
| Combate | Gerenciador de iniciativa, turnos, efeitos com duração e histórico para desfazer |
| Ferramentas do mestre | Dados, calculadoras, consulta, geradores, listas e encontros por ND/patamar |
| Documentos | Biblioteca de PDF, DOCX, ODT e Markdown com leitor e busca |
| Imagens e mapas | Biblioteca de imagens com corte, retratos e mapas com visão dos jogadores |
| Configurações | Tema, backup e restauração, armazenamento e limpeza de arquivos sem uso |

### Fase 9 (concluída na ordem D → A → B)

- **D. Acabamentos:**
  - corte de imagem arrastando;
  - limpeza de arquivos sem uso;
  - importador do Obsidian com imagens e fichas.
- **A. Fichas de Daggerheart:**
  - criador nos passos do livro: classe e subclasse, herança, atributos, informações, equipamento, origem,
    Experiências, cartas de domínio, vínculos e revisão;
  - ficha com Evasão, Proficiência, limiares, PV, PF, Esperança, PA, ataques e Experiências;
  - armas e armaduras lidas das tabelas do pacote;
  - cartas de domínio escolhidas do pacote, filtradas pelos domínios da classe e pelo nível;
  - item da classe vai para o inventário;
  - perguntas de origem e vínculos vão para a história;
  - prévia de cada subclasse no criador;
  - Ancestralidade Mista (duas ancestralidades, primeira habilidade de uma e segunda da outra);
  - distribuição de atributos sem repetir valores já usados;
  - cartas de domínio na ficha: mão (5 ativas) e reserva, troca de graça no descanso ou marcando PF, botões de
    custo (Esperança e PF), "uma vez por descanso", marcadores, situações (Em Frenesi…), escolhas da carta
    (Vitalidade, Mestre do Ofício) e bônus aplicados (Dom do domínio com 4 cartas na mão, limiares, Evasão,
    Armadura, ataque, dano, conjuração), transcritos em `scripts/lib/dh-cartas.mjs`;
  - subir de nível de uma vez: conquistas do patamar, opções de avanço marcadas como no guia de classe
    (inclusive multiclasse), limiares, carta de domínio do nível e troca opcional.
- **B. Progressão do Tormenta20:** as escolhas do pacote aparecem ao subir de nível. Além disso:
  - pré-requisitos em texto são conferidos;
  - o custo dos aprimoramentos de magias é somado;
  - efeitos de poderes, raças e classes são aplicados na ficha (crítico, CD, RD, formas, Golpe Pessoal, usos
    com PM, dano sofrido, ataque contra o alvo pela Tabela 5-3 etc.). O detalhe está em `docs/pendencias.md`.

### Visual

O tema padrão é o "Livro": papel claro, menu de texto no topo e cartões como blocos com fio. O visual anterior,
com Cinzel, brilhos e cantoneiras, saiu.

### Pacotes de regras

Os pacotes são gerados fora do repositório, em `D:\DedePrograms\mimir-pacotes`, a partir dos cofres do Obsidian,
e **não são distribuídos** porque contêm texto dos livros.

| Pacote | Versão | Entradas | Conteúdo |
|---|---|---|---|
| `daggerheart-basico.json` | 0.4.0 | 454 | 71 regras, 9 classes, 18 ancestralidades, 9 comunidades, 133 adversários, 19 ambientes, 6 cenários e 189 cartas de domínio |
| `tormenta20-basico.json` | 1.16.0 | 1295 | 17 raças, 14 classes, 35 origens, 20 divindades, 29 perícias, 493 poderes, 198 magias, 80 ameaças, 154 itens mágicos, equipamento, locais e regras |

Os geradores ficam em `scripts/`:

```powershell
node scripts/obsidian-daggerheart.mjs "E:/Eu/RPG - Obsidian/Daggerheart" "D:/DedePrograms/mimir-pacotes/daggerheart-basico.json"
```

O pacote do Daggerheart sai sem avisos e sem pendências. No cofre:

- o capítulo 4 está completo (Usando e Escolhendo Adversários);
- as fichas do apêndice têm imagens;
- as 189 cartas de domínio estão no formato do cofre, com custo de troca.

### Testes

- 157 testes de unidade (Vitest) e 10 testes de ponta a ponta (Playwright).
- Os testes usam pacotes fictícios em `tests/fixtures`, nunca texto dos livros.

## O que falta

### Daggerheart

- **Cartas com efeito só no texto.** Bônus que valem para aliados, contra um alvo ou numa rolagem só ("+2
  na rolagem", dados de dano extra) continuam no texto da carta; a ficha aplica os bônus fixos e os de situação.
- **Personagem sem armadura.** Os limiares mostram só o nível, porque a regra para isso não está no pacote.
- **Conferir os rótulos com a edição em português usada** ("Patamar", "Pontos de fadiga", "Limiares de
  dano"…).

### Tormenta20

- Pré-requisitos de poderes fora dos formatos legíveis não são verificados.
- Ficam só com a descrição os poderes sem número na ficha do personagem: ações adicionais, condições em
  inimigos, auras, invocações, efeitos em aliados e o que depende do mestre.
- Poderes adicionados fora do subir de nível não perguntam atributo ou perícia.

### App em geral

- **Fase 9, item C (material para os jogadores):** exportar uma "visão do jogador" (mapa público, fichas,
  handouts, resumo de sessões) como arquivo para abrir no navegador de cada um. Ainda não começou.
- **Combate:** ataques e habilidades de criaturas não são automatizados. "Anterior" não devolve rodadas de
  efeitos já descontadas. O Daggerheart usa ordem livre, sem iniciativa.
- **Mapas:** sem grade, tokens, névoa de guerra ou medição (não é VTT). A visão dos jogadores é só uma prévia
  na mesma tela.
- **Geradores:** as listas de nomes, eventos e ganchos vêm vazias, porque não inventamos conteúdo. É preciso
  criar ou importar as suas.
- **Encontros:** o sorteio não calcula a dificuldade para o grupo.
- **Documentos:** sem OCR, então PDF escaneado não tem busca. PDF com senha não abre. Exportar para PDF usa a
  impressão do navegador.
- **Campanhas:** um personagem fica em uma campanha por vez (transferir cria uma cópia).
- **Idioma:** só pt-BR.

## Regras do projeto

- Nenhuma regra inventada: os números vêm do livro, pelo pacote.
- O texto das notas do cofre não é alterado; só a formatação é corrigida.
- Marcas d'água e rodapés dos PDFs são removidos e nunca entram no cofre nem nas imagens.
- Os pacotes ficam fora do repositório e não são enviados a ninguém.
- Fixtures de teste são fictícias.
- O repositório não usa Prettier: nunca reformatar arquivos inteiros.

Mais detalhes em `docs/` (arquitetura, banco de dados, formato de pacotes, motor de regras, desenvolvimento,
decisões e pendências).
