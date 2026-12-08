/**
 * Mapas: gravação com histórico, camadas, marcadores, relações e filtros de
 * visibilidade (visão do mestre × visão dos jogadores).
 */
import { getDb } from '@/core/database/db';
import { deleteRecord, saveRecord } from '@/core/history/history';
import type { ImageRecord } from '@/core/images/types';
import { createId } from '@/shared/utilities/ids';
import type { MapLayer, MapMarker, MapRecord, Visibility } from './types';

export const MAPS_MODULE = 'maps';

export type MapDraft = Omit<MapRecord, 'createdAt' | 'updatedAt' | 'rev'> & Partial<Pick<MapRecord, 'createdAt' | 'updatedAt' | 'rev'>>;

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);

export function newLayer(name: string, patch: Partial<MapLayer> = {}): MapLayer {
  return { id: createId(), name, visible: true, visibility: 'publico', color: '#c9a227', ...patch };
}

export function normalizeMap<T extends Partial<MapDraft>>(m: T): T & MapDraft {
  const out = { schemaVersion: 1, name: '', imageId: '', fileId: '', width: 0, height: 0, layers: [], markers: [], description: '', visibility: 'mestre', ...m } as T & MapDraft;
  if (!out.layers.length) out.layers = [newLayer('Geral', { id: 'geral' })];
  const ids = new Set(out.layers.map((l) => l.id));
  out.markers = out.markers.map((k) => ({ ...k, x: clamp01(k.x), y: clamp01(k.y), layerId: ids.has(k.layerId) ? k.layerId : out.layers[0]!.id, links: k.links ?? [] }));
  return out;
}

export function newMap(image: Pick<ImageRecord, 'id' | 'fileId' | 'width' | 'height' | 'name'>, patch: Partial<MapDraft> = {}): MapDraft {
  return normalizeMap({ id: createId(), name: image.name, imageId: image.id, fileId: image.fileId, width: image.width, height: image.height, ...patch });
}

export async function getMap(id: string): Promise<MapRecord | undefined> {
  const r = (await getDb().maps.get(id)) as unknown as MapRecord | undefined;
  return r ? (normalizeMap(r) as MapRecord) : undefined;
}

export async function listMaps(filter: { campaignId?: string } = {}): Promise<MapRecord[]> {
  const db = getDb();
  const rows = (filter.campaignId ? await db.maps.where('campaignId').equals(filter.campaignId).toArray() : await db.maps.toArray()) as unknown as MapRecord[];
  return rows.map((m) => normalizeMap(m) as MapRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveMap(m: MapDraft, summary: string, action = 'editar'): Promise<MapRecord> {
  const n = normalizeMap(m);
  if (!n.name.trim()) throw new Error('Dê um nome ao mapa.');
  if (!n.imageId) throw new Error('Escolha uma imagem para o mapa.');
  if (n.parentId === n.id) throw new Error('Um mapa não pode estar dentro de si mesmo.');
  return saveRecord<MapRecord>('maps', n, { module: MAPS_MODULE, action, summary, entityType: 'maps' });
}

export async function deleteMap(m: Pick<MapRecord, 'id' | 'name'>): Promise<void> {
  await deleteRecord('maps', m.id, { module: MAPS_MODULE, action: 'excluir', summary: `Mapa "${m.name}" excluído`, entityType: 'maps' });
}

export function newMarker(layerId: string, x: number, y: number, patch: Partial<MapMarker> = {}): MapMarker {
  return { id: createId(), layerId, x: clamp01(x), y: clamp01(y), label: '', note: '', icon: 'pin', color: '', visibility: 'publico', links: [], ...patch };
}

/** O que cada visão enxerga: o mestre vê tudo; jogadores só o público em camadas públicas. */
export type MapView = 'mestre' | 'jogadores';

export function visibleTo(v: Visibility, view: MapView): boolean {
  return view === 'mestre' || v === 'publico';
}

export function visibleMarkers(m: Pick<MapRecord, 'layers' | 'markers'>, view: MapView): MapMarker[] {
  const layers = new Map(m.layers.map((l) => [l.id, l]));
  return m.markers.filter((k) => {
    const l = layers.get(k.layerId);
    return !!l && l.visible && visibleTo(l.visibility, view) && visibleTo(k.visibility, view);
  });
}

/** Remove uma camada; os marcadores vão para outra camada (ou são removidos). */
export function removeLayer<T extends Pick<MapRecord, 'layers' | 'markers'>>(m: T, layerId: string, moveTo?: string): T {
  if (m.layers.length <= 1) throw new Error('O mapa precisa de ao menos uma camada.');
  const layers = m.layers.filter((l) => l.id !== layerId);
  const markers = moveTo ? m.markers.map((k) => (k.layerId === layerId ? { ...k, layerId: moveTo } : k)) : m.markers.filter((k) => k.layerId !== layerId);
  return { ...m, layers, markers };
}

/** Ao remover um marcador, tira também as ligações de outros marcadores para ele. */
export function removeMarker<T extends Pick<MapRecord, 'markers'>>(m: T, markerId: string): T {
  return {
    ...m,
    markers: m.markers.filter((k) => k.id !== markerId).map((k) => ({ ...k, links: k.links.filter((l) => !(l.type === 'marcador' && l.id === markerId)) })),
  };
}

/** Marcadores (de qualquer mapa) que apontam para este mapa. */
export async function mapBacklinks(mapId: string): Promise<{ map: MapRecord; marker: MapMarker }[]> {
  const all = await listMaps();
  return all.flatMap((map) => map.markers.filter((k) => k.links.some((l) => l.type === 'mapa' && l.id === mapId)).map((marker) => ({ map, marker })));
}
