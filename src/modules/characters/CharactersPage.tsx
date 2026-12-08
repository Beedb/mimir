/**
 * Lista de personagens e modelos: criar, importar, duplicar, exportar e excluir.
 */
import { PortraitImg } from '@/modules/images/Portrait';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { deleteCharacter, duplicateCharacter, exportCharacter, importCharacter, listCharacters } from '@/core/characters/repository';
import type { CharacterRecord } from '@/core/characters/types';
import { notify } from '@/core/notifications/notify';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, Card, Dialog, EmptyState, FileDrop, PageHeader, SearchInput, Tabs, uiStyles } from '@/shared/components/uiAll';
import { downloadJson } from '@/shared/utilities/download';
import { formatDateTime, normalizeSearch } from '@/shared/utilities/ids';
import s from './characters.module.css';

export function characterFileName(c: CharacterRecord): string {
  const base = normalizeSearch(c.name || 'personagem').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'personagem';
  return `${base}.mimir-personagem.json`;
}

export function CharactersPage() {
  const all = useLiveQuery(() => listCharacters(), []);
  const [tab, setTab] = useState<'character' | 'template'>('character');
  const [query, setQuery] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { settings } = useSettings();

  const q = normalizeSearch(query);
  const list = (all ?? []).filter(
    (c) => c.kind === tab && (!q || normalizeSearch([c.name, c.player, c.concept, c.race?.name, ...c.classes.map((x) => x.name)].join(' ')).includes(q)),
  );
  const counts = { character: all?.filter((c) => c.kind === 'character').length ?? 0, template: all?.filter((c) => c.kind === 'template').length ?? 0 };

  const remove = async (c: CharacterRecord) => {
    const ok = await confirm({
      title: c.kind === 'template' ? 'Excluir modelo' : 'Excluir personagem',
      message: (
        <p>
          <strong>{c.name || 'Sem nome'}</strong> será removido. A exclusão pode ser desfeita pelo histórico enquanto nenhuma operação posterior depender dela.
        </p>
      ),
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteCharacter(c);
    notify.success(`"${c.name || 'Sem nome'}" excluído.`);
  };

  const onImport = async (files: File[]) => {
    let okCount = 0;
    for (const f of files) {
      try {
        const rec = await importCharacter(JSON.parse(await f.text()));
        okCount++;
        if (files.length === 1) navigate(`/personagens/${rec.id}`);
      } catch (e) {
        notify.error(`Não foi possível importar ${f.name}`, (e as Error).message);
      }
    }
    if (okCount) {
      notify.success(`${okCount} personagem(ns) importado(s).`);
      setImportOpen(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Personagens"
        title="Personagens e fichas"
        subtitle="Crie personagens guiados pelas regras dos pacotes instalados. Cálculos, validações e rolagens usam o motor de regras — nada é inventado fora dos pacotes."
        actions={
          <>
            <Button icon="upload" onClick={() => setImportOpen(true)}>
              Importar
            </Button>
            <ButtonLink to="/personagens/novo" variant="primary" icon="plus">
              Novo personagem
            </ButtonLink>
          </>
        }
      />

      <div className={s.toolbar}>
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'character', label: `Personagens (${counts.character})` },
            { id: 'template', label: `Modelos (${counts.template})` },
          ]}
        />
        <SearchInput label="Buscar personagens" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, jogador, raça, classe…" />
      </div>

      {all && list.length === 0 && (
        <EmptyState
          icon={tab === 'template' ? 'copy' : 'person'}
          title={query ? 'Nada encontrado' : tab === 'template' ? 'Nenhum modelo' : 'Nenhum personagem ainda'}
          actions={
            !query && tab === 'character' ? (
              <ButtonLink to="/personagens/novo" variant="primary" icon="plus">
                Criar personagem
              </ButtonLink>
            ) : undefined
          }
        >
          {!query && tab === 'template' && <p>Salve um personagem como modelo (menu da ficha ou botão “Salvar como modelo”) para reutilizar a construção.</p>}
          {!query && tab === 'character' && <p>O criador passo a passo usa as raças, classes, origens e tabelas do pacote do sistema.</p>}
        </EmptyState>
      )}

      <div className={uiStyles.grid}>
        {list.map((c) => {
          const sys = resolveSystem(c.system);
          return (
            <Card key={c.id} className={s.charCard}>
              <Link to={`/personagens/${c.id}`} className={s.charLink}>
                <PortraitImg record={c} className={s.portraitSmall} fallback={<span className={s.portraitSmall} aria-hidden="true">{(c.name || '?').slice(0, 1).toUpperCase()}</span>} />
                <span>
                  <span className={s.charName}>{c.name || 'Sem nome'}</span>
                  <span className={s.charMeta}>
                    {[c.race?.name, c.classes.map((x) => `${x.name} ${x.levels}`).join(' / ')].filter(Boolean).join(' • ') || 'Construção incompleta'}
                  </span>
                </span>
              </Link>
              <div className={s.charBadges}>
                <Badge>{sys.shortName}</Badge>
                <Badge tone="accent">Nível {c.level}</Badge>
                {c.player && <Badge>{c.player}</Badge>}
              </div>
              <p className={s.charDate}>Atualizado em {formatDateTime(c.updatedAt)}</p>
              <div className={s.charActions}>
                {c.kind === 'template' ? (
                  <Button
                    size="sm"
                    variant="primary"
                    icon="plus"
                    onClick={async () => {
                      const rec = await duplicateCharacter(c, { kind: 'character', name: c.name });
                      navigate(`/personagens/${rec.id}`);
                    }}
                  >
                    Usar modelo
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    icon="copy"
                    onClick={async () => {
                      await duplicateCharacter(c, { kind: 'template', name: c.name });
                      notify.success('Modelo salvo.', 'Disponível na aba Modelos.');
                    }}
                  >
                    Salvar como modelo
                  </Button>
                )}
                <Button size="sm" icon="copy" iconOnly onClick={() => duplicateCharacter(c).then(() => notify.success('Cópia criada.'))}>
                  Duplicar
                </Button>
                <Button size="sm" icon="download" iconOnly onClick={() => downloadJson(exportCharacter(c), characterFileName(c), settings.files.exportPretty)}>
                  Exportar JSON
                </Button>
                <Button size="sm" variant="danger" icon="trash" iconOnly onClick={() => remove(c)}>
                  Excluir
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Dialog title="Importar personagem" open={importOpen} onClose={() => setImportOpen(false)}>
        <p className={uiStyles.muted}>Arquivos exportados pelo Mímir (.json). O conteúdo é validado antes de ser gravado; o personagem recebe um novo identificador.</p>
        <FileDrop accept=".json,application/json" multiple onFiles={onImport}>
          Solte aqui ou clique para escolher arquivos de personagem
        </FileDrop>
      </Dialog>
    </>
  );
}
