/**
 * Retratos de fichas e NPCs vindos da biblioteca de imagens.
 *
 * O registro guarda `portraitImageId` (a imagem da biblioteca) e uma cópia da
 * miniatura em `portrait`, que serve de reserva se a imagem for excluída e
 * mantém exportações e cópias entre campanhas autossuficientes.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { addImage, getImage, listImages } from '@/core/images/repository';
import type { ImageRecord } from '@/core/images/types';
import { notify } from '@/core/notifications/notify';
import { Button, Dialog, FileDrop, SearchInput } from '@/shared/components/uiAll';
import { browserProbe } from './hooks';
import { ImageTile } from './ImagesPage';
import s from './images.module.css';

export interface PortraitFields {
  portrait?: string;
  portraitImageId?: string;
}

/** Fonte atual do retrato: a miniatura viva da biblioteca ou a cópia guardada. */
export function usePortraitSrc(r: PortraitFields): string | undefined {
  const img = useLiveQuery(() => (r.portraitImageId ? getImage(r.portraitImageId) : undefined), [r.portraitImageId]);
  return img?.thumb || r.portrait || undefined;
}

export function PortraitImg({ record, className, alt = '', fallback }: { record: PortraitFields; className?: string; alt?: string; fallback: ReactNode }) {
  const src = usePortraitSrc(record);
  return src ? <img src={src} alt={alt} className={className} /> : <>{fallback}</>;
}

/** Valores a gravar ao escolher uma imagem da biblioteca. */
export const portraitFrom = (img: ImageRecord): Required<PortraitFields> => ({ portraitImageId: img.id, portrait: img.thumb });

export function PortraitPicker({
  open,
  onClose,
  current,
  onPick,
  onRemove,
}: {
  open: boolean;
  onClose: () => void;
  current?: string;
  onPick: (v: Required<PortraitFields>) => void;
  onRemove?: () => void;
}) {
  const images = useLiveQuery(() => (open ? listImages() : undefined), [open]);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const list = (images ?? [])
    .filter((i) => !q || i.name.toLowerCase().includes(q) || i.tags.some((t) => t.includes(q)) || i.folderId.toLowerCase().includes(q))
    .sort((a, b) => Number(b.folderId.startsWith('Retratos')) - Number(a.folderId.startsWith('Retratos')));
  const pick = (img: ImageRecord) => {
    onPick(portraitFrom(img));
    onClose();
  };
  const upload = async (files: File[]) => {
    try {
      const r = await addImage(files[0]!, files[0]!.name, browserProbe, { folder: 'Retratos', tags: ['retrato'] });
      if (r.status === 'duplicada') notify.info(`Essa imagem já estava na biblioteca ("${r.existing.name}").`);
      pick(r.status === 'criada' ? r.image : r.existing);
    } catch (e) {
      notify.error((e as Error).message);
    }
  };
  return (
    <Dialog
      title="Retrato"
      open={open}
      onClose={onClose}
      wide
      footer={
        <>
          {onRemove && current && (
            <Button
              variant="ghost"
              icon="x"
              onClick={() => {
                onRemove();
                onClose();
              }}
            >
              Remover retrato
            </Button>
          )}
          <Button onClick={onClose}>Fechar</Button>
        </>
      }
    >
      <FileDrop accept="image/*" onFiles={(f) => void upload(f)}>
        <span>Enviar uma imagem nova (vai para a biblioteca, pasta “Retratos”)</span>
      </FileDrop>
      <p className={s.muted}>Para enquadrar o rosto, abra a imagem em Imagens e use o corte — o retrato acompanha.</p>
      {(images ?? []).length > 0 && (
        <>
          <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} label="Pesquisar na biblioteca" />
          <div className={s.picker}>
            {list.map((i) => (
              <ImageTile key={i.id} image={i} selected={i.id === current} onOpen={() => pick(i)} />
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
