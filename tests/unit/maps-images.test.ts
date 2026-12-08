// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from '../helpers';
import { getDb } from '@/core/database/db';
import { clampCrop, fit, normalizeFolder, normalizeTags, outputRect, rotateBy, rotatedSize } from '@/core/images/geometry';
import { addImage, deleteImage, duplicateGroups, folderTree, imageUsages, listImages, type ImageProbe } from '@/core/images/repository';
import { newCharacter, saveCharacter } from '@/core/characters/repository';
import { deleteOrphanFiles, findOrphanFiles } from '@/core/files/files';
import { getMap, mapBacklinks, newLayer, newMap, newMarker, removeLayer, removeMarker, saveMap, visibleMarkers } from '@/core/maps/repository';

const probe: ImageProbe = async () => ({ width: 400, height: 200, thumb: 'data:image/png;base64,' });
const png = (seed: number) => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, seed])], { type: 'image/png' });

beforeEach(async () => {
  await freshDb();
});

describe('geometria de imagens', () => {
  it('rotação, corte e ajuste', () => {
    expect(rotatedSize(400, 200, 90)).toEqual({ w: 200, h: 400 });
    expect(rotateBy(0, -90)).toBe(270);
    expect(clampCrop({ x: 0, y: 0, w: 1, h: 1 })).toBeNull();
    expect(clampCrop({ x: 0.5, y: 0.5, w: 0.9, h: 0.9 })).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
    expect(outputRect(400, 200, { rotate: 0, flipH: false, crop: { x: 0.25, y: 0, w: 0.5, h: 1 } })).toEqual({ sx: 100, sy: 0, sw: 200, sh: 200 });
    expect(fit(1000, 500, 100)).toEqual({ w: 100, h: 50 });
    expect(normalizeTags([' Mapa', 'mapa', 'Vila '])).toEqual(['mapa', 'vila']);
    expect(normalizeFolder(' Mapas / / Reino ')).toBe('Mapas/Reino');
  });
});

describe('biblioteca de imagens', () => {
  it('detecta duplicatas pelo conteúdo e permite duplicar de propósito', async () => {
    const a = await addImage(png(1), 'vale.png', probe, { folder: 'Mapas/Teste', tags: ['Mapa'] });
    expect(a.status).toBe('criada');
    const b = await addImage(png(1), 'copia.png', probe);
    expect(b.status).toBe('duplicada');
    await addImage(png(1), 'copia.png', probe, { allowDuplicate: true });
    await addImage(png(2), 'outra.png', probe);
    const all = await listImages();
    expect(all).toHaveLength(3);
    expect(duplicateGroups(all)).toHaveLength(1);
    expect(folderTree(all)).toEqual(['Mapas', 'Mapas/Teste']);
    await expect(addImage(new Blob(['x'], { type: 'text/plain' }), 'nota.txt', probe)).rejects.toThrow();
  });

  it('indica onde a imagem é usada', async () => {
    const r = await addImage(png(3), 'reino.png', probe);
    if (r.status !== 'criada') throw new Error();
    const m = await saveMap(newMap(r.image, { name: 'Reino Teste' }), 'Criado', 'criar');
    const ch = await saveCharacter(newCharacter('tormenta20', { name: 'Heroína Teste', portraitImageId: r.image.id, portrait: r.image.thumb }), 'Criado', 'criar');
    expect((await imageUsages(r.image.id)).map((u) => [u.type, u.id])).toEqual([
      ['mapa', m.id],
      ['personagem', ch.id],
    ]);
    expect(await findOrphanFiles()).toEqual([]);
    await deleteImage(r.image);
    expect(await listImages()).toHaveLength(0);
    // O mapa ainda usa o arquivo; sem o mapa, ele fica órfão (mas restaurável pelo histórico).
    expect(await findOrphanFiles()).toEqual([]);
    await getDb().maps.delete(m.id);
    const orphans = await findOrphanFiles();
    expect(orphans.map((o) => [o.id, o.inHistory])).toEqual([[r.image.fileId, true]]);
    expect((await deleteOrphanFiles(orphans.map((o) => o.id))).count).toBe(1);
    expect(await getDb().files.count()).toBe(0);
  });
});

describe('mapas', () => {
  const img = { id: 'img1', fileId: 'f1', width: 100, height: 50, name: 'Mapa Teste' };

  it('visibilidade: jogadores só veem o público em camadas públicas', () => {
    const secret = newLayer('Segredos', { visibility: 'mestre' });
    const m = newMap(img, { layers: [newLayer('Geral', { id: 'g' }), secret] });
    m.markers = [newMarker('g', 0.1, 0.1), newMarker('g', 0.2, 0.2, { visibility: 'privado' }), newMarker(secret.id, 0.3, 0.3)];
    expect(visibleMarkers(m, 'mestre')).toHaveLength(3);
    expect(visibleMarkers(m, 'jogadores')).toHaveLength(1);
    m.layers[0]!.visible = false;
    expect(visibleMarkers(m, 'mestre')).toHaveLength(1);
  });

  it('remover camada move marcadores; remover marcador limpa ligações', () => {
    const extra = newLayer('Extra');
    const m = newMap(img, { layers: [newLayer('Geral', { id: 'g' }), extra] });
    const a = newMarker(extra.id, 0.5, 0.5);
    const b = newMarker('g', 2, -1, { links: [{ type: 'marcador', id: a.id }] });
    m.markers = [a, b];
    const moved = removeLayer(m, extra.id, 'g');
    expect(moved.markers.every((k) => k.layerId === 'g')).toBe(true);
    expect(() => removeLayer(moved, 'g')).toThrow();
    expect(removeMarker(m, a.id).markers[0]!.links).toEqual([]);
  });

  it('grava, normaliza posições e encontra quem aponta para o mapa', async () => {
    const alvo = await saveMap(newMap(img, { name: 'Cidade Teste' }), 'Criado', 'criar');
    const base = newMap(img, { name: 'Reino Teste' });
    base.markers = [newMarker(base.layers[0]!.id, 2, -1, { label: 'Portão', links: [{ type: 'mapa', id: alvo.id }] })];
    const saved = await saveMap(base, 'Criado', 'criar');
    expect((await getMap(saved.id))!.markers[0]).toMatchObject({ x: 1, y: 0 });
    expect((await mapBacklinks(alvo.id)).map((b) => b.marker.label)).toEqual(['Portão']);
    await expect(saveMap({ ...saved, parentId: saved.id }, 'x')).rejects.toThrow();
  });
});
