/**
 * Detalhe de uma imagem: dados, edição não destrutiva (rotação, espelho,
 * corte), onde é usada, duplicatas, downloads e exclusão.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { downloadBlob } from '@/core/import-export/backup';
import { clampCrop, rotateBy } from '@/core/images/geometry';
import { deleteImage, findByHash, getImage, getImageBlob, imageUsages, saveImage } from '@/core/images/repository';
import { exportEdited, makeThumb, renderEdited } from '@/core/images/render';
import { NO_EDIT, type ImageEdit, type ImageRecord } from '@/core/images/types';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Checkbox, Dialog, Field, TextArea, TextInput } from '@/shared/components/uiAll';
import { formatBytes } from '../hooks';
import s from '../images.module.css';

export function ImageDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const image = useLiveQuery(() => getImage(id), [id]);
  if (image === undefined) return null;
  if (!image) {
    return (
      <Dialog title="Imagem não encontrada" open onClose={onClose} footer={<Button onClick={onClose}>Fechar</Button>}>
        <p>Ela pode ter sido excluída.</p>
      </Dialog>
    );
  }
  return <Detail key={image.id + image.rev} image={image} onClose={onClose} />;
}

const pct = (n: number) => String(Math.round(n * 100));

function Detail({ image, onClose }: { image: ImageRecord; onClose: () => void }) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [name, setName] = useState(image.name);
  const [folder, setFolder] = useState(image.folderId);
  const [tags, setTags] = useState(image.tags.join(', '));
  const [description, setDescription] = useState(image.description);
  const [credits, setCredits] = useState(image.credits);
  const [favorite, setFavorite] = useState(image.favorite);
  const [edit, setEdit] = useState<ImageEdit>(image.edit);
  const [crop, setCrop] = useState(() => {
    const c = image.edit.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    return { x: pct(c.x), y: pct(c.y), w: pct(c.w), h: pct(c.h) };
  });
  const [preview, setPreview] = useState('');
  const usages = useLiveQuery(() => imageUsages(image.id), [image.id]);
  const twins = useLiveQuery(async () => (await findByHash(image.hash)).filter((x) => x.id !== image.id), [image.hash, image.id]);

  const effective: ImageEdit = { ...edit, crop: clampCrop({ x: Number(crop.x) / 100, y: Number(crop.y) / 100, w: Number(crop.w) / 100, h: Number(crop.h) / 100 }) };
  const editKey = JSON.stringify(effective);
  useEffect(() => {
    let alive = true;
    getImageBlob(image)
      .then((b) => renderEdited(b, JSON.parse(editKey) as ImageEdit, 1200))
      .then((c) => alive && setPreview(c.toDataURL('image/png')))
      .catch(() => alive && setPreview(''));
    return () => {
      alive = false;
    };
  }, [image, editKey]);

  const editChanged = editKey !== JSON.stringify(image.edit);
  const save = async () => {
    try {
      const thumb = editChanged ? await makeThumb(await getImageBlob(image), effective) : image.thumb;
      await saveImage({ ...image, name: name.trim(), folderId: folder, tags: tags.split(','), description, credits, favorite, edit: effective, thumb }, `Imagem "${name.trim()}" editada`);
      notify.success('Imagem salva.');
    } catch (e) {
      notify.error((e as Error).message);
    }
  };
  const remove = async () => {
    const used = usages?.length ?? 0;
    const ok = await confirm({
      title: 'Excluir imagem',
      message: (
        <p>
          “{image.name}” sai da biblioteca{used ? ` ; ${used} uso(s) (mapas perdem o fundo, retratos mantêm uma cópia)` : ''}. Pode ser desfeito pelo histórico.
        </p>
      ),
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    await deleteImage(image);
    onClose();
  };

  return (
    <Dialog
      title={image.name}
      open
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="danger" icon="trash" onClick={remove}>
            Excluir
          </Button>
          <Button onClick={onClose}>Fechar</Button>
          <Button variant="primary" icon="check" onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <div className={s.detail}>
        <div className={s.preview}>
          {preview ? <img className={s.previewImg} src={preview} alt={`Prévia de ${image.name}`} /> : <p className={s.muted}>Carregando prévia…</p>}
          <div className={s.actions}>
            <Button size="sm" icon="rotate" onClick={() => setEdit((e) => ({ ...e, rotate: rotateBy(e.rotate, -90), crop: null }))}>
              Girar à esquerda
            </Button>
            <Button size="sm" icon="rotate" onClick={() => setEdit((e) => ({ ...e, rotate: rotateBy(e.rotate, 90), crop: null }))}>
              Girar à direita
            </Button>
            <Button size="sm" onClick={() => setEdit((e) => ({ ...e, flipH: !e.flipH }))} aria-pressed={edit.flipH}>
              Espelhar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              onClick={() => {
                setEdit(NO_EDIT);
                setCrop({ x: '0', y: '0', w: '100', h: '100' });
              }}
            >
              Original
            </Button>
          </div>
          <fieldset className={s.cropGrid} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className={s.muted}>Corte (% da imagem girada)</legend>
            {(['x', 'y', 'w', 'h'] as const).map((k) => (
              <Field key={k} label={{ x: 'Esquerda', y: 'Topo', w: 'Largura', h: 'Altura' }[k]} htmlFor={`crop-${k}`}>
                <TextInput id={`crop-${k}`} type="number" min={k === 'w' || k === 'h' ? 1 : 0} max={100} value={crop[k]} onChange={(e) => setCrop((c) => ({ ...c, [k]: e.target.value }))} />
              </Field>
            ))}
          </fieldset>
          <div className={s.actions}>
            <Button size="sm" icon="download" onClick={async () => downloadBlob(await getImageBlob(image), fileName(image.name, image.type))}>
              Baixar original
            </Button>
            <Button size="sm" icon="download" onClick={async () => downloadBlob(await exportEdited(await getImageBlob(image), effective), `${image.name}-editada.png`)}>
              Baixar editada (PNG)
            </Button>
            <Button size="sm" icon="map" onClick={() => navigate(`/mapas?novo=${image.id}`)}>
              Criar mapa
            </Button>
          </div>
          <p className={s.muted} style={{ margin: 0 }}>
            Original: {image.width}×{image.height} · {formatBytes(image.size)} · {image.type}
          </p>
        </div>
        <div className={s.form}>
          <Field label="Nome" htmlFor="img-name">
            <TextInput id="img-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Pasta" htmlFor="img-folder" help='Ex.: "Retratos/Vilões".'>
            <TextInput id="img-folder" value={folder} onChange={(e) => setFolder(e.target.value)} maxLength={200} />
          </Field>
          <Field label="Tags" htmlFor="img-tags" help="Separadas por vírgula.">
            <TextInput id="img-tags" value={tags} onChange={(e) => setTags(e.target.value)} maxLength={300} />
          </Field>
          <Checkbox label="Favorita" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
          <Field label="Descrição" htmlFor="img-desc">
            <TextArea id="img-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Créditos/fonte" htmlFor="img-credits">
            <TextInput id="img-credits" value={credits} onChange={(e) => setCredits(e.target.value)} maxLength={300} />
          </Field>
          <div>
            <strong>Onde é usada</strong>
            {usages && !usages.length && <p className={s.muted}>Em nenhum mapa ou retrato.</p>}
            <ul className={s.list}>
              {(usages ?? []).map((u) => (
                <li key={u.id}>
                  <Badge>{{ mapa: 'Mapa', personagem: 'Retrato', npc: 'NPC' }[u.type]}</Badge> <Link to={u.href}>{u.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          {twins && twins.length > 0 && (
            <div>
              <strong>Duplicatas (mesmo conteúdo)</strong>
              <ul className={s.list}>
                {twins.map((t) => (
                  <li key={t.id}>
                    <Link to={`/imagens?imagem=${t.id}`}>{t.name}</Link>
                    {t.folderId ? <span className={s.muted}> · {t.folderId}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function fileName(name: string, type: string): string {
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }[type] ?? 'img';
  return `${name}.${ext}`;
}
