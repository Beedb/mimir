# Motor de regras

Código em `src/core/rules-engine/`. Não usa `eval`/`Function`; as expressões são tokenizadas, analisadas
(parser Pratt) e interpretadas sobre uma árvore validada.

## Linguagem de expressões

- Números, textos entre aspas, `verdadeiro`/`falso`.
- Aritmética `+ - * / %`, comparação `== != < <= > >=`, lógica `e`, `ou`, `não` (também `&& || !`).
- Variáveis com caminho: `atributos.for`, `recursos.pv.max`, `nivel`, `alvo.defesa`, `rolagem.ataque`.
- Dados: `1d20`, `2d6`, `d8`, `4d6kh3` (mantém maiores), `2d20kl1` (mantém menores).
- Funções permitidas: `min`, `max`, `floor`, `ceil`, `round`, `abs`, `clamp(x,a,b)`, `if(c,a,b)`,
  `dice(n,lados)`, `has(lista, valor)`.
- Limites: 2000 caracteres, profundidade 64, 2000 nós, até 1000 dados/1000 lados.
  Segmentos `__proto__`, `prototype`, `constructor` são proibidos; só propriedades próprias são lidas.

## Peças

| Arquivo | Função |
|---|---|
| `evaluator.ts` | `evaluate`, `evaluateNumber`, `evaluateBoolean`, `validateExpression` (cache LRU) |
| `dice.ts` | rolador criptográfico (sem viés), rolador com semente, rolador fixo para testes |
| `derived.ts` | `computeDerived`: fórmulas + modificadores (`add/mul/set/min/max`) em ordem topológica, com detecção de ciclos e detalhamento |
| `requirements.ts` | requisitos em três estados: **válido**, **aviso**, **inválido**; exceções do mestre |
| `actions.ts` | `planAction` (valida, rola, calcula custos/efeitos) → `applyChanges` / `revertChanges` |

Variáveis ausentes: por padrão geram erro; nas configurações é possível tratá-las como zero.

## Observação

O adaptador do Tormenta20 só declara **chaves** derivadas (`defesa`, `pvMax`, `pmMax`, `meioNivel`,
`deslocamento`, `carga`). As fórmulas em si devem vir do seu pacote (`rules.formulas`) — o app não inventa regras.
