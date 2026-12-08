/**
 * Visualizador de mapa: zoom (roda, botões, teclado), arrastar para mover,
 * tela cheia, marcadores clicáveis e — em modo de edição — clique para criar
 * e arrastar para reposicionar marcadores.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MARKER_GLYPH, type MapLayer, type MapMarker } from '@/core/maps/types';
import { cx } from '@/shared/utilities/cx';
import { Button } from '@/shared/components/uiAll';
import s from '../maps.module.css';

type View = { z: number; tx: number; ty: number };
const MIN = 0.05;
const MAX = 8;

export function MapViewer({
  src,
  width,
  height,
  markers,
  layers,
  selectedId,
  editing,
  onSelect,
  onAdd,
  onMove,
  toolbar,
}: {
  src: string | null;
  width: number;
  height: number;
  markers: MapMarker[];
  layers: MapLayer[];
  selectedId: string | null;
  editing: boolean;
  onSelect: (id: string | null) => void;
  onAdd: (x: number, y: number) => void;
  onMove: (id: string, x: number, y: number) => void;
  toolbar?: ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ z: 1, tx: 0, ty: 0 });
  const drag = useRef<{ kind: 'pan' | 'marker'; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ id: string; x: number; y: number } | null>(null);

  const fitView = useCallback(() => {
    const el = box.current;
    if (!el || !width || !height) return;
    const z = Math.min(el.clientWidth / width, el.clientHeight / height) || 1;
    setView({ z, tx: (el.clientWidth - width * z) / 2, ty: (el.clientHeight - height * z) / 2 });
  }, [width, height]);
  useLayoutEffect(fitView, [fitView]);
  useEffect(() => {
    const onFs = () => setTimeout(fitView, 50);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, [fitView]);

  const zoomAt = (factor: number, px?: number, py?: number) =>
    setView((v) => {
      const el = box.current!;
      const cx0 = px ?? el.clientWidth / 2;
      const cy0 = py ?? el.clientHeight / 2;
      const z = Math.min(MAX, Math.max(MIN, v.z * factor));
      return { z, tx: cx0 - ((cx0 - v.tx) * z) / v.z, ty: cy0 - ((cy0 - v.ty) * z) / v.z };
    });

  // Roda do mouse (listener não passivo para impedir a rolagem da página).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const toMap = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.tx) / view.z / width, y: (clientY - r.top - view.ty) / view.z / height };
  };

  const layerColor = new Map(layers.map((l) => [l.id, l.color]));
  const shown = markers.map((m) => (ghost?.id === m.id ? { ...m, x: ghost.x, y: ghost.y } : m));

  return (
    <div className={s.viewerWrap} ref={wrap}>
      <div className={s.actions}>
        <Button size="sm" icon="zoomOut" iconOnly onClick={() => zoomAt(1 / 1.3)}>
          Afastar
        </Button>
        <span className={s.zoom} aria-live="polite">
          {Math.round(view.z * 100)}%
        </span>
        <Button size="sm" icon="zoomIn" iconOnly onClick={() => zoomAt(1.3)}>
          Aproximar
        </Button>
        <Button size="sm" variant="ghost" onClick={fitView}>
          Ajustar
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setView((v) => ({ z: 1, tx: v.tx, ty: v.ty }))}>
          100%
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon="maximize"
          onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void wrap.current?.requestFullscreen?.())}
        >
          Tela cheia
        </Button>
        {toolbar}
      </div>
      <div
        ref={box}
        className={cx(s.viewer, editing && s.viewerEdit)}
        role="application"
        aria-label={editing ? 'Mapa em edição: clique para criar marcador, arraste marcadores para mover' : 'Mapa: arraste para mover, roda ou +/− para zoom'}
        tabIndex={0}
        onKeyDown={(e) => {
          const step = 60;
          if (e.key === '+' || e.key === '=') zoomAt(1.2);
          else if (e.key === '-') zoomAt(1 / 1.2);
          else if (e.key === '0') fitView();
          else if (e.key === 'ArrowLeft') setView((v) => ({ ...v, tx: v.tx + step }));
          else if (e.key === 'ArrowRight') setView((v) => ({ ...v, tx: v.tx - step }));
          else if (e.key === 'ArrowUp') setView((v) => ({ ...v, ty: v.ty + step }));
          else if (e.key === 'ArrowDown') setView((v) => ({ ...v, ty: v.ty - step }));
          else if (e.key === 'Escape') onSelect(null);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const markerEl = (e.target as HTMLElement).closest<HTMLElement>('[data-marker]');
          const id = markerEl?.dataset.marker;
          if (id && editing) {
            const m = markers.find((x) => x.id === id)!;
            drag.current = { kind: 'marker', id, sx: e.clientX, sy: e.clientY, ox: m.x, oy: m.y, moved: false };
          } else if (!id) {
            drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.tx, oy: view.ty, moved: false };
          } else return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.sx;
          const dy = e.clientY - d.sy;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          d.moved = true;
          if (d.kind === 'pan') setView((v) => ({ ...v, tx: d.ox + dx, ty: d.oy + dy }));
          else setGhost({ id: d.id!, x: Math.min(1, Math.max(0, d.ox + dx / view.z / width)), y: Math.min(1, Math.max(0, d.oy + dy / view.z / height)) });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          if (d.kind === 'marker') {
            if (d.moved && ghost) onMove(d.id!, ghost.x, ghost.y);
            else onSelect(d.id!);
            setGhost(null);
            return;
          }
          if (d.moved) return;
          if (editing) {
            const p = toMap(e.clientX, e.clientY);
            if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) onAdd(p.x, p.y);
          } else onSelect(null);
        }}
      >
        <div className={s.stage} style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.z})`, width, height }}>
          {src && <img src={src} width={width} height={height} alt="" draggable={false} />}
          {shown.map((m) => (
            <button
              key={m.id}
              type="button"
              data-marker={m.id}
              className={cx(s.marker, selectedId === m.id && s.markerSelected, m.visibility !== 'publico' && s.markerHidden)}
              style={{ left: m.x * width, top: m.y * height, transform: `translate(-50%, -100%) scale(${1 / view.z})`, transformOrigin: '50% 100%' }}
              onClick={(e) => {
                e.stopPropagation();
                if (!editing) onSelect(m.id);
              }}
              aria-label={`Marcador ${m.label || 'sem nome'}`}
            >
              <span className={s.markerGlyph} style={{ background: m.color || layerColor.get(m.layerId) || '#c9a227' }}>
                <span aria-hidden="true">{MARKER_GLYPH[m.icon]}</span>
              </span>
              {m.label && <span className={s.markerLabel}>{m.label}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
