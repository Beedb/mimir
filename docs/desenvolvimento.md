# Desenvolvimento e publicação

## Requisitos

Node.js 20+ e npm.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento (Vite) |
| `npm run typecheck` | verificação de tipos |
| `npm test` | testes unitários (Vitest) |
| `npm run build` | `tsc -b` + build de produção em `dist/` |
| `npm run preview` | serve `dist/` na porta 4173 |
| `npm run test:e2e` | testes Playwright (desktop e móvel) sobre o build |

`npm run dev` e `npm run build` executam antes `scripts/copy-pdfjs-assets.mjs`, que copia cmaps, fontes padrão,
perfis ICC e WASM do `pdfjs-dist` para `public/pdfjs/` (pasta ignorada pelo git).

Primeira vez com e2e: `npx playwright install chromium`.

## Testes

- `tests/unit/`: expressões, motor de regras, pacotes (validação, diff, transformações) e banco
  (repositório, histórico, backup) com `fake-indexeddb`; formatos, ZIP, conversores, importação e diff
  de versões da Biblioteca Documental; campanhas (transferência, exportação/importação), NPCs (cópia e
  vínculo), tabelas roláveis, listas/modelos e calculadoras.
- `tests/e2e/`: navegação, criação de pacote pelo armário, persistência após recarregar, importação de documentos com revisão, leitura, busca e duplicatas; personagens; campanha com sessão, registro, preparação e NPC; ferramentas do mestre (dados, listas, gerador e resultados salvos).
- O conteúdo de `tests/fixtures/` é fictício e serve apenas para testes.

## Publicação no GitHub Pages

O workflow `.github/workflows/deploy.yml` roda os testes, gera o build e publica a cada push em `main`.

1. Crie o repositório no GitHub e envie o código.
2. Em **Settings → Pages**, escolha **Source: GitHub Actions**.
3. O app usa `base: './'` e rotas por hash, então funciona em `https://<usuario>.github.io/<repo>/`
   sem configuração extra. Para um caminho fixo, defina `BASE_PATH` no build.

A política de segurança de conteúdo (CSP) é injetada apenas no build de produção.

## Pacote do Tormenta20 a partir do Obsidian

`node scripts/obsidian-t20.mjs "<pasta T20 do cofre>" "<saida.json>"` converte o compêndio em Markdown num
pacote `mimir.package` (raças, classes, origens, divindades, perícias, poderes, armas, armaduras, itens,
magias e regras). O pacote contém o texto do livro: gere-o fora do repositório e não o publique.

## Pacote do Daggerheart a partir do Obsidian

`node scripts/obsidian-daggerheart.mjs "<pasta Daggerheart do cofre>" "<saida.json>"` gera o pacote
`daggerheart-basico` seguindo `0 - Sumario/Sumario.md`: link com âncora vira um assunto por título, link sem
âncora vira um assunto por nota; notas em Classes, Ancestralidades, Comunidades e Domínios entram mesmo sem
link próprio. Notas vazias aparecem como pendentes no relatório. Mesma regra: gere fora do repositório.

## Ícones

`node scripts/generate-icons.mjs` regenera os PNG do PWA a partir de `public/icons/mimir.svg`.
