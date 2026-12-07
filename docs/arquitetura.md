# Arquitetura

## Princípios

- **Local-first/offline**: nenhum backend; dados em IndexedDB; PWA com precache.
- **Núcleo agnóstico de sistema**: o código central não conhece regras de nenhum RPG. Cada sistema tem um
  *adaptador* (`src/systems/<id>/adapter.ts`) que declara estrutura (atributos, recursos, categorias padrão,
  tipos de conteúdo e campos) — **nunca** conteúdo de regras.
- **Pacotes são dados não confiáveis**: validados com zod, textos sanitizados (DOMPurify), expressões
  interpretadas por um parser próprio. Nenhum código de pacote é executado.
- **Sem funcionalidade falsa**: módulos ainda não feitos aparecem como "planejado / Fase N".

## Stack

React 19 · TypeScript (strict) · Vite · CSS Modules + variáveis CSS · Dexie (IndexedDB) · zod · marked +
DOMPurify · pdfjs-dist · fflate · mammoth · vite-plugin-pwa · Vitest · Playwright. Roteamento por hash (`HashRouter`), compatível com
subdiretório do GitHub Pages.

## Estrutura de pastas

```
src/
  app/                 shell da aplicação
    initialization/    abertura do banco, configurações, armazenamento persistente
    layouts/           layout principal (menu lateral, topo, gaveta móvel)
    providers/         Settings, Confirm, Notification, atualização PWA
    router/            rotas (lazy), página de erro e 404
    modules.ts         registro dos módulos e status de entrega
  core/                serviços independentes de UI e de sistema
    database/          esquema Dexie e tipos
    documents/         formatos, ZIP seguro, conversores (EPUB, ODT, Markdown…), PDF.js, importação,
                       exportação e repositório da Biblioteca Documental
    events/            barramento de eventos tipado
    files/             armazenamento de arquivos com deduplicação por hash
    history/           histórico de operações e desfazer
    import-export/     backup e restauração
    notifications/     notificações
    packages/          esquema, validação, diff, transformações, repositório
    campaigns/         campanhas, sessões, trajetórias, transferência de personagens, exportação/importação
    gm/                preparações, listas aleatórias, resultados salvos, tabelas roláveis, sorteios, calculadoras
    npcs/              NPCs e inimigos: cópia, vínculo, conversão de ameaças de pacote, compartilhamento
    rules-engine/      lexer, parser, avaliador, dados, derivados, requisitos, ações
    settings/          esquema e serviço de configurações
    storage/           favoritos e recentes
    validation/        sanitização de HTML/Markdown
  systems/             adaptadores de sistema (tormenta20, daggerheart).
                       `creature` diz qual tipo de conteúdo é a criatura do sistema (NPCs, encontros)
  modules/             telas funcionais
    campaigns/         campanhas (abas configuráveis) e página da sessão
    dashboard/         painel inicial
    gm-tools/          ferramentas do mestre (painel, dados, calculadoras, tabelas, consulta, geradores,
                       listas, resultados salvos, preparações)
    npcs/              biblioteca e ficha de NPCs/inimigos
    documents/         Central de Bibliotecas, Biblioteca Documental, página do documento e leitores
                       (readers/: PDF, texto corrido, imagem, ZIP, painel de anotações)
    packages/          armário de pacotes
    rules-library/     biblioteca de regras + editor
    settings/          configurações
    planned/           página honesta de módulo em construção
  shared/              componentes, hooks, estilos e utilitários reutilizáveis
tests/unit, tests/e2e  testes
```

## Fluxo de dados

1. A UI chama serviços de `core/` (nunca o Dexie diretamente para escrita de pacotes).
2. O repositório de pacotes grava em transação: pacote, conteúdos, snapshot de versão e histórico.
3. `useLiveQuery` atualiza a UI automaticamente; o barramento de eventos avisa outros serviços.

## Componentes compartilhados

`src/shared/components/ui.tsx`: Button, ButtonLink, Card, CardLink, Badge, OriginBadge, PageHeader,
EmptyState, Dialog (com foco preso), Field, TextInput, TextArea, Select, Checkbox, SearchInput, Tabs,
FileDrop. Também Markdown (sanitizado), Icon (SVG próprio), QuickRoll.

## Temas

Tokens em `src/shared/styles/tokens.css`: temas `noite`, `carmesim` e `pergaminho`; densidade, escala de
fonte, alto contraste e redução de movimento aplicados como atributos no `<html>`.

## Biblioteca Documental

- **Detecção de formato** pelo conteúdo (assinatura e estrutura do ZIP), não só pela extensão; conteúdo que não
  corresponde à extensão é recusado.
- **ZIP seguro** (`core/documents/zip.ts`): limite de entradas, de tamanho por entrada e total, taxa de compressão
  (zip bomb) e caminhos inseguros ignorados.
- **Nenhum código do documento é executado**: HTML de EPUB/DOCX/ODT/Markdown passa por DOMPurify; SVG é exibido
  como `<img>`; o PDF.js roda com XFA desligado.
- **Leitores**: PDF paginado com renderização sob demanda e camada de texto; os demais formatos de texto são
  convertidos para um `FlowDocument` (capítulos + sumário). Busca e destaques usam a CSS Custom Highlight API,
  sem alterar o DOM do documento.
- **Anotações** guardam a citação e a ocorrência, não offsets de DOM, para sobreviver a mudanças de layout.

## Personagens e fichas

- **Registro agnóstico** (`core/characters/types.ts`): escolhas (raça, classe, origem… como referências `pacote:assunto`),
  atributos base e bônus, perícias, inventário, recursos, modificadores, valores manuais, exceções e layout.
  Nada calculado é gravado: a ficha é sempre recalculada.
- **Regras ativas** (`core/characters/systemRules.ts`): fórmulas, tabelas e recursos de todos os pacotes
  habilitados do sistema (extensões por último) + assuntos visíveis.
- **Adaptador** (`SystemAdapter.character`, implementado em `systems/tormenta20/character.ts`): interpreta os
  campos estruturados (bônus de raça, PV/PM por nível, perícias da classe, armaduras, armas, círculo de magias)
  e as tabelas do pacote (compra de pontos, XP, dinheiro inicial, rolagem de atributos). Fórmulas globais passam
  por `computeDerived`; `valorPericia`, `bonusAtaque`, `bonusDano` e `custoMagia` são avaliadas por item.
  Modificadores podem mirar derivados, `pericias.<id>`, `ataque` e `dano`.
- **Persistência** (`core/characters/repository.ts`): toda alteração passa por `saveRecord` (histórico com
  desfazer); rolagens são registradas com `logOperation` (sem desfazer, com os dados da rolagem).
- **Ficha** (`modules/characters`): blocos declarados no adaptador (`sheetBlocks`), layout por personagem.

## Campanhas e ferramentas do mestre

- **Campanha** (`core/campaigns`): a ficha continua sendo a fonte dos dados do personagem; a campanha guarda
  a trajetória (participante, situação, entrada, notas). Transferir cria um personagem novo com as partes
  escolhidas (`TRANSFER_PARTS`) e `copiedFrom`; a origem não é alterada. A exportação leva campanha, sessões,
  preparações e NPCs; a importação gera ids novos e remapeia as referências.
- **NPCs** (`core/npcs`): `linkedTo` faz do registro um vínculo — `resolveNpc` exibe os dados do original
  (outro NPC ou assunto de pacote convertido por `contentToNpc`) e mantém só as notas locais. Excluir um NPC com
  vínculos é bloqueado.
- **Tabelas roláveis** (`core/gm/tables.ts`): só reconhece o que a tabela declara — cabeçalhos de dado (d%, 2d12)
  ou colunas de faixas contínuas; coluna de grupo (ex.: ND); listas em duas colunas são unidas. Dados no início
  de um resultado ("2d6x10 TC") podem ser rolados; "Veja a Tabela X-Y" vira atalho.
- **Sorteios** (`core/gm/random.ts`): pesos inteiros como numa tabela, modelos `{lista}`/`{1d6}` com até 4 níveis,
  filtros de assuntos por tipo, campo (contém ou exato), etiqueta e texto. Tudo usa o rolador do motor de regras.
- **Calculadoras** (`core/gm/calculators.ts`): distribuição exata por enumeração (até 200 mil combinações) ou
  amostragem, sem regras de sistema.

