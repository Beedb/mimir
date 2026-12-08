# Banco de dados

IndexedDB via Dexie, banco `mimir`. Esquema em `src/core/database/db.ts` (`SCHEMA_VERSIONS`).

## Migrações

Cada versão do esquema é uma entrada em `SCHEMA_VERSIONS`. **Nunca altere uma versão já publicada**: adicione
uma nova com `stores` e, se preciso, `upgrade`. Todo registro tem `id`, `createdAt`, `updatedAt` e `rev`.

## Tabelas

| Tabela | Uso |
|---|---|
| `meta`, `settings` | metadados internos e configurações por seção |
| `systems` | reservado para sistemas instalados |
| `packages` | manifesto, hash, origem da instalação, `enabled`, `authoring`, `extends` |
| `packageVersions` | snapshot completo de cada versão do pacote |
| `contents` | assuntos indexados (`uid = pacote:entrada`, sistema, categoria, tipo, texto de busca) |
| `favorites`, `recents` | coleções pessoais |
| `history` | operações com `before/after`, `seq` monotônico e desfazer |
| `files`, `backups` | blobs deduplicados e backups locais |
| `documents` | documento da Biblioteca Documental: título, formato, pasta, etiquetas, versão principal, posições de leitura |
| `documentVersions` | cada versão (arquivo original intacto em `files`); a versão principal é a exibida |
| `documentTexts` | índice de texto extraído por versão (busca no conteúdo), preenchido em segundo plano |
| `annotations` | marcadores, destaques e notas, sempre ligados a uma versão (`targetType`/`targetId`) |
| `folders` | pastas por módulo (`module` + `parentId`) |
| `characters` | personagens e modelos (`kind: character/template`), formato `mimir.character` v1 — ver `src/core/characters/types.ts` |
| `campaigns` | campanha: participantes, trajetórias dos personagens, registros (pistas, missões…), informações, notas e layout das abas — ver `src/core/campaigns/types.ts` |
| `sessions` | sessões (número, data, situação, resumo, diário, notas, presença, personagens, NPCs, recompensas, preparação) |
| `npcs` | NPCs e inimigos (`kind`), ficha simples/avançada, `campaignId` (ausente = biblioteca pessoal), `linkedTo`/`copiedFrom` |
| `preparations` | preparações de sessão (texto livre, agenda, eventos, NPCs, encontros, informações-chave) |
| `randomLists` | listas aleatórias pessoais com pesos (nomes, eventos, ganchos…) |
| `generated` | resultados de geradores salvos na biblioteca pessoal |
| `combats` | combates (fase 7): combatentes, ordem, rodada, efeitos e registro |
| `images` | biblioteca de imagens (fase 8): metadados, pasta (`folderId` = caminho), tags, edição não destrutiva e miniatura; o original fica em `files` |
| `maps` | mapas (fase 8): imagem de fundo (`imageId`/`fileId`), camadas, marcadores com ligações e visibilidade |
| `sheets`, `enemies` | reservadas (inimigos usam `npcs` com `kind: inimigo`) |

Versão 2 do esquema: adicionou `documentVersions`, `documentTexts`, `folders` e novos índices em
`documents`/`annotations`. O backup tem o grupo **documentos**, que leva junto versões, textos, anotações,
pastas e arquivos.

Versão 3 do esquema: adicionou `preparations`, `randomLists` e `generated` e índices `kind`/`campaignId` em
`npcs`. No backup, `preparations` entra no grupo **campanhas** e as listas/resultados no grupo **mestre**.

## Histórico e desfazer

`saveRecord`/`deleteRecord` registram a operação. `undo` só desfaz se o `rev` atual do registro for o mesmo
gravado no histórico; caso contrário lança `UndoBlockedError` (algo mais recente depende dele).

## Backup e restauração

- Formato JSON com grupos selecionáveis, blobs em base64 e checksum SHA‑256 do conteúdo canônico.
- A restauração analisa conflitos por tabela e aplica a estratégia escolhida: **pular**, **substituir** ou
  **manter ambos**. Antes de restaurar é criado automaticamente um backup de segurança.
