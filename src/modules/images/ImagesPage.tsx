/**
 * Biblioteca central de imagens: importação (com detecção de duplicatas),
 * pastas, tags, favoritos e busca.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addImage, duplicateGroups, folderTree, listImages } from '@/core/images/repository';
import type { ImageRecord } from '@/core/images/types';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Checkbox, Dialog, EmptyState, Field, FileDrop, PageHeader, SearchInput, Select, TextInput } from '@/shared/components/uiAll';
import { browserProbe, formatBytes } from './hooks';
import { ImageDialog } from './components/ImageDialog';
import s from './images.module.css';

export function ImagesPage() {
  const images = useLiveQuery(() => listImages(), []);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const folder = params.get('pasta') ?? '';
  const tag = params.get('tag') ?? '';
  const [favOnly, setFavOnly] = useState(false);
  const [dupOnly, setDupOnly] = useState(false);
  const [importing, setImporting] = useState(false);
  const openId = params.get('imagem');
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const all = images ?? [];
  const folders = folderTree(all);
  const tags = [...new Set(all.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const dupIds = new Set(duplicateGroups(all).flat().map((i) => i.id));
  const q = query.trim().toLowerCase();
  const list = all.filter(
    (i) =>
      (!folder || i.folderId === folder || i.folderId.startsWith(`${folder}/`)) &&
      (!tag || i.tags.includes(tag)) &&
      (!favOnly || i.favorite) &&
      (!dupOnly || dupIds.has(i.id)) &&
      (!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q) || i.tags.some((t) => t.includes(q))),
  );
  const totalSize = all.reduce((n, i) => n + i.size, 0);

  return (
    <>
      <PageHeader
        eyebrow="Bibliotecas"
        title="Imagens"
        subtitle="Retratos, mapas, cenas e handouts. O original nunca é alterado: corte e rotação são guardados à parte."
        actions={
          <Button variant="primary" icon="upload" onClick={() => setImporting(true)}>
            Importar imagens
          </Button>
        }
      />
      <div className={s.toolbar}>
        <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} label="Pesquisar imagens" />
        <Field label="Pasta" htmlFor="im-folder">
          <Select id="im-folder" value={folder} onChange={(e) => set('pasta', e.target.value)}>
            <option value="">Todas</option>
            {folders.map((f) => (
              <option key={f} value={f}>
                {'— '.repeat(f.split('/').length - 1)}
                {f.split('/').at(-1)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tag" htmlFor="im-tag">
          <Select id="im-tag" value={tag} onChange={(e) => set('tag', e.target.value)}>
            <option value="">Todas</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox label="Favoritas" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} />
        <Checkbox label={`Duplicadas (${dupIds.size})`} checked={dupOnly} onChange={(e) => setDupOnly(e.target.checked)} disabled={!dupIds.size && !dupOnly} />
        <span className={s.muted}>
          {all.length} imagem(ns) · {formatBytes(totalSize)}
        </span>
      </div>
      {images && !all.length && (
        <EmptyState icon="image" title="Nenhuma imagem ainda" actions={<Button icon="upload" onClick={() => setImporting(true)}>Importar imagens</Button>}>
          Importe PNG, JPEG, WebP, GIF ou SVG. Imagens repetidas são detectadas pelo conteúdo.
        </EmptyState>
      )}
      {images && all.length > 0 && !list.length && <p className={s.muted}>Nenhuma imagem com esses filtros.</p>}
      <div className={s.grid}>
        {list.map((i) => (
          <ImageTile key={i.id} image={i} duplicate={dupIds.has(i.id)} onOpen={() => set('imagem', i.id)} />
        ))}
      </div>
      <ImportDialog open={importing} onClose={() => setImporting(false)} defaultFolder={folder} />
      {openId && <ImageDialog id={openId} onClose={() => set('imagem', '')} />}
    </>
  );
}

export function ImageTile({ image: i, duplicate, onOpen, selected }: { image: ImageRecord; duplicate?: boolean; onOpen: () => void; selected?: boolean }) {
  return (
    <button type="button" className={`${s.tile} ${selected ? s.tileSelected : ''}`} onClick={onOpen} aria-label={`Abrir ${i.name}`} aria-pressed={selected}>
      {i.thumb ? <img className={s.thumb} src={i.thumb} alt="" /> : <span className={s.thumb} />}
      {i.favorite && (
        <span className={s.fav} aria-label="favorita">
          ★
        </span>
      )}
      <span className={s.tileName}>{i.name}</span>
      <span className={s.tileMeta}>
        {i.width}×{i.height}
        {i.folderId ? ` · ${i.folderId}` : ''}
        {duplicate ? ' · ' : ''}
        {duplicate && <Badge tone="warning">duplicada</Badge>}
      </span>
    </button>
  );
}

function ImportDialog({ open, onClose, defaultFolder }: { open: boolean; onClose: () => void; defaultFolder: string }) {
  const [folder, setFolder] = useState(defaultFolder);
  const [tags, setTags] = useState('');
  const [allowDup, setAllowDup] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (files: File[]) => {
    setBusy(true);
    let made = 0;
    const dups: string[] = [];
    const errors: string[] = [];
    for (const f of files) {
      try {
        const r = await addImage(f, f.name, browserProbe, { folder, tags: tags.split(','), allowDuplicate: allowDup });
        if (r.status === 'criada') made++;
        else dups.push(`${f.name} (igual a "${r.existing.name}")`);
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
    setBusy(false);
    if (made) notify.success(`${made} imagem(ns) importada(s).`);
    if (dups.length) notify.warning(`Já estavam na biblioteca: ${dups.join(', ')}.`);
    if (errors.length) notify.error(errors.join(' '));
    if (made) onClose();
  };
  return (
    <Dialog title="Importar imagens" open={open} onClose={onClose} footer={<Button onClick={onClose}>Fechar</Button>}>
      <Field label="Pasta" htmlFor="ii-folder" help='Use "/" para subpastas, ex.: Mapas/Arton.'>
        <TextInput id="ii-folder" value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={200} />
      </Field>
      <Field label="Tags" htmlFor="ii-tags" help="Separadas por vírgula.">
        <TextInput id="ii-tags" value={tags} onChange={(e) => setTags(e.target.value)} maxLength={300} />
      </Field>
      <Checkbox label="Importar mesmo se já existir (duplicar)" checked={allowDup} onChange={(e) => setAllowDup(e.target.checked)} />
      {busy ? (
        <p className={s.muted}>Importando…</p>
      ) : (
        <FileDrop accept="image/*" multiple onFiles={(f) => void run(f)}>
          <span>Arraste imagens ou clique para escolher</span>
        </FileDrop>
      )}
    </Dialog>
  );
}
