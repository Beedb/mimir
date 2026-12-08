# Mímir

Gerenciador pessoal de RPG, **local-first e offline**, publicado como site estático (GitHub Pages).
Não é VTT, não tem login nem servidor: todos os dados ficam no navegador (IndexedDB).

Sistemas suportados: **Tormenta20** (completo) e **Daggerheart** (biblioteca, pacotes, NPCs/adversários e ferramentas do mestre; sem fichas ainda).
Nenhum conteúdo de regras vem embutido: os pacotes são criados/importados por você.

## Começando

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # testes unitários (Vitest)
npm run build      # gera dist/
npm run preview    # serve dist/ em http://localhost:4173
npm run test:e2e   # testes de ponta a ponta (Playwright)
```

## O que já funciona

- **Armário de pacotes** (`#/pacotes`): criar (modelo T20, vazio, extensão, cópia), importar JSON com validação e
  revisão de diferenças, exportar, duplicar, combinar, ativar/desativar, versões com restauração, modo de autoria.
- **Biblioteca de Regras** (`#/regras`): navegação Categoria → Subcategoria → Assunto, busca, favoritos, editor
  simples (Markdown) e estruturado (seções, referências, mecânicas), personalização de conteúdo oficial via extensão.
- **Motor de regras seguro**: expressões próprias (sem `eval`), dados, fórmulas derivadas, requisitos, ações.
- **Central de Bibliotecas** (`#/bibliotecas`) e **Biblioteca Documental** (`#/documentos`): importa PDF, EPUB,
  DOCX, ODT, Markdown, TXT, JSON, imagens (PNG/JPG/WEBP), SVG e ZIP — arquivos soltos, pastas ou ZIP — com
  revisão e detecção de duplicatas (hash, nome, tamanho e formato). Pastas, etiquetas, favoritos, recentes,
  busca no título e no conteúdo. Leitores com sumário, busca, zoom, tela cheia, temas claro/escuro/sépia,
  fonte e espaçamento ajustáveis, última posição, marcadores, destaques coloridos e notas. Versões com
  comparação e escolha da principal; exportação do original, TXT, Markdown, JSON e ZIP organizado
  (reimportável com metadados e anotações).
- **Personagens e fichas** (`#/personagens`): criador passo a passo (conceito, raça, classe, atributos por compra
  de pontos/rolagem/livre, origem, perícias, divindade, equipamento, revisão) guiado pelos assuntos e tabelas do
  pacote; ficha modular (mover, redimensionar, ocultar blocos; modelos visuais Padrão, Combate, Exploração,
  Consulta rápida) com cálculos automáticos pelas fórmulas do pacote, validação em três estados com exceção do
  mestre, rolagens com histórico, dano/cura/gasto de PM, magias com custo, inventário com carga e itens
  equipados, subir de nível (multiclasse, XP, marcos), modificadores e valores manuais, histórico com desfazer,
  modelos de personagem, importação/exportação JSON e impressão.
- **Campanhas** (`#/campanhas`): visão geral, participantes, personagens (vínculo com a ficha, trajetória na
  campanha e transferência entre campanhas por cópia total ou seletiva — a origem não muda), sessões com diário
  livre e registro estruturado (resumo, presença, NPCs envolvidos, recompensas, notas), pistas, mistérios,
  missões, decisões e consequências, informações importantes, notas, histórico da campanha com desfazer, abas
  organizáveis por campanha e exportação/importação da campanha inteira.
- **NPCs e inimigos** (`#/npcs`): biblioteca pessoal e por campanha, ficha simples que evolui para avançada
  (campos de ameaça do sistema + campos livres), cópia independente ou vínculo com o original (outro NPC ou
  ameaça de pacote), cartões compactos e detalhados, exportação/importação para compartilhar.
- **Ferramentas do mestre** (`#/mestre`): painel geral; dados com histórico; calculadoras (distribuição exata
  e chance contra alvo); tabelas dos pacotes para consulta e rolagem (por ND, subtabelas, dados no resultado);
  consulta rápida de regras; geradores rápidos e avançados (NPCs, tesouros, recompensas, nomes, eventos,
  ocorrências, missões, ganchos, itens, artefatos, encontros e combinação livre) usando só tabelas e assuntos
  dos pacotes e suas listas pessoais; resultados temporários que podem ser salvos; preparação de sessão com
  editor livre e modelos (agenda, eventos, NPCs, encontros, informações-chave) ligada à campanha e à sessão.
- **Combate** (`#/combate`): gerenciador sem mapa — iniciativa (rolada, manual ou ordem livre), turnos e
  rodadas, PV/PM/fadiga com dano, cura e temporário (aceita fórmulas), condições dos pacotes e efeitos com
  duração, fora de combate/oculto, registro, combatentes de fichas (sincronização opcional), NPCs, criaturas
  dos pacotes ou avulsos; encontros do gerador viram combate com um clique.
- **Imagens** (`#/imagens`): biblioteca central com pastas, tags, favoritas e busca; detecção de duplicatas
  pelo conteúdo; rotação, espelho e corte não destrutivos (o original é preservado) com miniaturas; downloads
  do original e da versão editada; indicação de onde cada imagem é usada.
- **Mapas** (`#/mapas`): visualizador com zoom, arrastar e tela cheia; camadas com cor e visibilidade;
  marcadores com ícone, nota, visibilidade (público, privado, só o mestre) e ligações para outros mapas,
  marcadores, NPCs, personagens, combates, regras e links; submapas; visão do mestre × visão dos jogadores.
- **Configurações**: aparência/temas, acessibilidade, pesquisa, arquivos, regras, documentos, armazenamento.
- **Dados**: backup completo/seletivo com checksum, restauração com análise de conflitos e backup de segurança,
  histórico com desfazer, armazenamento persistente.
- **PWA**: instala e funciona offline.
- Rolador rápido de dados (`Ctrl+Shift+D`).

Todas as fases planejadas estão implementadas; lacunas conhecidas ficam em `docs/pendencias.md`.

## Documentação

Veja [docs/](docs/README.md).
