# Formato de pacotes — `mimir.package` v1

Um pacote é um arquivo JSON. Esquema exato: `src/core/packages/schema.ts`. Validação: `validate.ts`.
Para começar, use **Pacotes → Baixar modelo** (gera um pacote vazio com as categorias do Tormenta20).

## Hierarquia

**Categoria → Subcategoria → Assunto** (no máximo 3 níveis). Categorias têm `parent` opcional
(apenas um nível). Cada assunto (`entries[]`) pertence a uma categoria e tem um `type` definido pelo
adaptador do sistema.

Tipos do Tormenta20: `regra`, `raca`, `classe`, `origem`, `divindade`, `pericia`, `poder`, `magia`, `arma`,
`armadura`, `item`, `item-magico`, `condicao`, `ameaca`, `local`.

Categorias padrão do Tormenta20: `personagem` (`racas`, `classes`, `origens`, `divindades`),
`pericias-poderes` (`pericias`, `poderes`), `equipamento` (`armas`, `armaduras-escudos`, `itens-gerais`,
`itens-superiores`), `magia` (`magias-arcanas`, `magias-divinas`, `magias-universais`), `jogo`
(`regras-gerais`, `combate`, `condicoes`), `mestre` (`ameacas`, `recompensas`, `itens-magicos`), `mundo` (…).

## Esqueleto (exemplo de estrutura — valores fictícios)

```json
{
  "format": "mimir.package",
  "formatVersion": 1,
  "id": "tormenta20-basico",
  "name": "Tormenta20 — Básico",
  "system": "tormenta20",
  "version": "1.0.0",
  "origin": "official",
  "sources": [
    { "id": "jda", "title": "Tormenta20 — Jogo do Ano", "abbreviation": "JdA" }
  ],
  "categories": [
    { "id": "personagem", "name": "Construção de Personagem", "order": 10 },
    { "id": "classes", "name": "Classes", "parent": "personagem", "order": 12 }
  ],
  "entries": [
    {
      "id": "exemplo-classe",
      "type": "classe",
      "title": "Nome da Classe",
      "category": "classes",
      "summary": "Resumo curto.",
      "references": [{ "source": "jda", "page": 0 }],
      "sections": [
        { "id": "descricao", "title": "Descrição", "content": "Texto em **Markdown**." },
        {
          "id": "caracteristicas", "title": "Características",
          "sections": [{ "id": "detalhe", "title": "Subseção", "content": "…" }]
        }
      ],
      "mechanics": {
        "fields": { "campo-do-adaptador": "valor" },
        "requirements": [{ "expr": "nivel >= 1", "message": "Mensagem", "severity": "warning" }],
        "progression": [{ "level": 1, "grants": ["outro-assunto"], "note": "…" }]
      }
    }
  ],
  "rules": {
    "formulas": { "chave": "expressão" },
    "resources": [{ "id": "pv", "name": "Pontos de Vida", "max": "expressão" }],
    "tables": []
  }
}
```

> Os textos, páginas e fórmulas acima são marcadores — preencha com o conteúdo do seu material.

## Campos principais

| Campo | Observação |
|---|---|
| `id` | minúsculas, números, `-`, `_`, `.` (até 120) |
| `origin` | `official` (transcrição de material publicado), `custom` (personalização), `homebrew` |
| `sources[]` / `references[]` | toda referência deve apontar para uma fonte declarada |
| `sections[]` | recursivas, até 4 níveis; conteúdo em Markdown sanitizado |
| `mechanics` | `fields`, `requirements`, `modifiers`, `formulas`, `actions`, `progression` |
| `rules` | fórmulas e modificadores globais, tabelas (com `roll`), recursos |
| `image` | apenas data URL base64 de imagem ou `mimir-image:<id>` |
| `dependencies[]` | `{ id, minVersion }` |

Expressões usam a linguagem descrita em [motor-de-regras.md](motor-de-regras.md) e são validadas na importação.

## Extensões

Um pacote com `extends: "<id>"` complementa outro:

- adiciona categorias e assuntos;
- `entries[].overrides: "pacote:entrada"` substitui um assunto do pacote base;
- `removeCategories: [...]` oculta categorias do base.

O conteúdo oficial nunca é editado diretamente: **Personalizar** cria uma cópia `custom` numa extensão.

## Importação e atualização

- Arquivo é lido com proteção (tamanho máximo, chaves perigosas rejeitadas) e validado.
- Mesmo `id` já instalado → é exibido o **diff** (assuntos, categorias, fontes, metadados, regras);
  cada mudança pode ser aceita ou rejeitada; conflitos com edições locais são destacados.
- Cada gravação gera um snapshot em **Versões**, que pode ser restaurado.

## Modo de autoria

Pacotes `official` importados são somente leitura. Um pacote `official` **criado no app** começa em modo de
autoria (editável) para você transcrever seu material; encerre a autoria quando terminar (pode reabrir).

## Limites

20 000 assuntos, 2 000 categorias, 200 seções por assunto, 200 000 caracteres por texto,
~3 MB por imagem, 64 MB por arquivo.

## Fórmulas usadas pela ficha (Tormenta20)

O adaptador de fichas lê estas chaves de `rules.formulas` (todas opcionais — sem a fórmula, o valor não aparece):

| Chave | Contexto disponível |
|---|---|
| `meioNivel`, `bonusTreino`, `defesa`, `pvMax`, `pmMax`, `deslocamento`, `carga` | `nivel`, `atributos.<id>`, `classe.pvIniciais/pvSubsequentes/pmTotal`, `raca.deslocamento`, `equipamento.armadura/escudo/armaduraPesada/penalidade` |
| `pontosAtributos` | orçamento da compra de pontos (custos na tabela `tabela-1-1…`) |
| `valorPericia` | acima + `pericia.atributo/treinada/armadura/outros` |
| `bonusAtaque`, `bonusDano` | acima + `pericias.<id>`, `arma.distancia` |
| `custoMagia` | acima + `magia.circulo` |

Tabelas reconhecidas pelo prefixo do id: `tabela-1-1` (custo e rolagem de atributos), `tabela-1-4` (XP por nível)
e `tabela-3-1` (dinheiro inicial). `rules.resources` define os recursos da ficha (ex.: PV e PM) e a chave do máximo.
