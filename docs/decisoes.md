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
próprio usuário; resultados são temporários até serem salvos. Balanceamento de encontros aguarda o combate (fase 7).
