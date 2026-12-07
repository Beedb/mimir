/**
 * Visualizador de imagens (PNG, JPG, WEBP, GIF) e SVG. O SVG é exibido como
 * <img>: o navegador não executa scripts nem carrega recursos externos nele.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { cx } from '@/shared/utilities/cx';
import type { ReaderHandle, ReaderProps } from './types';
import s from './reader.module.css';

export const ImageReader = forwardRef<ReaderHandle, ReaderProps & { svg?: boolean }>(function ImageReader({ blob, title, svg, onReady, onLocation, onError }, ref) {
  const [url, setUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [rotation, setRotation] = useState(0);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const typed = svg && blob.type !== 'image/svg+xml' ? new Blob([blob], { type: 'image/svg+xml' }) : blob;
    const u = URL.createObjectURL(typed);
    setUrl(u);
    onReady({ toc: [], total: 1, unit: null, canHighlight: false, canPrint: false, zoomable: true });
    onLocation({ locator: { page: 1 }, position: 1, progress: 1 });
    return () => URL.revokeObjectURL(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, svg]);

  useImperativeHandle(ref, () => ({
    goTo() {},
    async search() {
      return 0;
    },
    showHit() {},
    clearSearch() {},
    selection: () => null,
    zoom(delta) {
      if (delta === 'fit') return setZoom('fit');
      if (delta === 0) return setRotation((r) => (r + 90) % 360);
      setZoom((z) => {
        const cur = z === 'fit' ? fitRatio() : z;
        return Math.min(8, Math.max(0.1, Number((cur * (delta > 0 ? 1.25 : 0.8)).toFixed(3))));
      });
    },
  }));

  const fitRatio = () => {
    const el = scrollRef.current;
    if (!el || !natural) return 1;
    return Math.min(1, (el.clientWidth - 32) / natural.w, (el.clientHeight - 32) / natural.h);
  };

  if (!url) return <div className={s.loading}>Abrindo imagem…</div>;
  const style =
    zoom === 'fit' || !natural
      ? { transform: `rotate(${rotation}deg)` }
      : { width: natural.w * zoom, height: natural.h * zoom, transform: `rotate(${rotation}deg)` };
  return (
    <div ref={scrollRef} className={s.imageScroll} tabIndex={0} aria-label="Imagem" data-zoom={zoom === 'fit' ? 'fit' : Math.round(zoom * 100)}>
      <img
        src={url}
        alt={title}
        className={cx(s.image, zoom === 'fit' && s.imageFit)}
        style={style}
        onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth || 800, h: e.currentTarget.naturalHeight || 600 })}
        onError={() => onError('Não foi possível exibir a imagem (arquivo corrompido ou formato não suportado pelo navegador).')}
      />
    </div>
  );
});
