# Decisões arquiteturais

**ADR‑01 — Site estático local-first.** Sem backend nem login; IndexedDB + PWA. Privacidade e uso offline.

**ADR‑02 — React + TypeScript + Vite.** Ecossistema maduro, tipagem estrita, build estático simples.

**ADR‑03 — Dexie para IndexedDB.** Migrações versionadas, transações, consultas reativas (`useLiveQuery`).

**ADR‑04 — Rotas por hash.** Funcionam no GitHub Pages sem regras de reescrita.

**ADR‑05 — Linguagem de expressões própria.** Pacotes não podem executar código. Parser com lista branca
de funções, limites de tamanho/profundidade e bloqueio de acesso a protótipos.

**ADR‑06 — Pacotes como dados validados (zod).** Um formato único e versionado (`formatVersion`) para
oficial, personalizado e homebrew; origem sempre visível.

**ADR‑07 — Oficial imutável, personalização por extensão.** Preserva o original, permite atualizar o pacote
base e reaplicar personalizações. Exceção: pacotes oficiais criados no app têm modo de autoria.

**ADR‑08 — Adaptadores por sistema só com estrutura.** O núcleo não mistura regras de sistemas; o adaptador
declara categorias, tipos e campos; as regras vêm dos pacotes.

**ADR‑09 — Histórico com `rev`.** Desfazer só é permitido quando nada posterior depende do registro.

**ADR‑10 — Backups com checksum e backup de segurança.** Restauração nunca apaga dados sem cópia prévia.

**ADR‑11 — CSS Modules + tokens.** Sem framework de UI; temas por variáveis CSS.

**ADR‑12 — Ficha como fonte única; campanha guarda a trajetória.** Um personagem pertence a uma campanha por vez;
levar para outra é sempre uma cópia (total ou seletiva), para nunca alterar a origem.

**ADR‑13 — Cópia ou vínculo para NPCs.** Vínculos exibem o original (outro NPC ou assunto de pacote) e só guardam
notas; desvincular congela os dados atuais numa cópia independente.

**ADR‑14 — Geradores sem conteúdo inventado.** Geradores usam apenas tabelas e assuntos dos pacotes e listas do
próprio usuário; resultados são temporários até serem salvos. Encontros não têm balanceamento automático (sem regra genérica confiável); podem virar combate com um clique.

**ADR‑15 — Combate genérico, regras vindas do sistema.** O motor de combate (`src/core/combat/engine.ts`) é puro e
não conhece regras: iniciativa (fórmula e campo), recursos rastreados e estatísticas exibidas vêm do adaptador
(`adapter.combat`), das fichas e dos pacotes. Sistemas sem rolagem de iniciativa usam ordem livre. A sincronização
com a ficha é opcional por combatente e grava apenas recursos (atual/temporário) e condições.

**ADR‑16 — Imagens não destrutivas e deduplicadas.** O arquivo original nunca é alterado: rotação, espelho e
corte ficam em `edit` e são aplicados ao exibir/exportar; a miniatura é regenerada. Duplicatas são detectadas
pelo SHA-256 do conteúdo, e o mesmo arquivo é compartilhado entre registros.

**ADR‑17 — Mapas sem VTT.** Marcadores usam coordenadas relativas (0–1) à imagem, então trocar a resolução
não os desloca. Visibilidade em dois níveis (camada e marcador); a visão dos jogadores é um filtro local, sem
sincronização entre dispositivos.
