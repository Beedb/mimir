/**
 * Um mapa: visualizador, camadas, marcadores com relações e visibilidade,
 * visão do mestre × jogadores, submapas e quem aponta para este mapa.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { getCampaign, listCampaigns } from '@/core/campaigns/repository';
import { getImage } from '@/core/images/repository';
import { deleteMap, getMap, listMaps, mapBacklinks, newLayer, newMarker, removeLayer, removeMarker, saveMap, visibleMarkers, type MapDraft, type MapView } from '@/core/maps/repository';
import { VISIBILITY_LABEL, type MapRecord, type Visibility } from '@/core/maps/types';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, EmptyState, Field, PageHeader, Select, TextArea, TextInput } from '@/shared/components/uiAll';
import { useFileUrl } from '@/modules/images/hooks';
import { MapViewer } from './components/MapViewer';
import { MarkerPanel } from './components/MarkerPanel';
import s from './maps.module.css';

export type MapCommit = (fn: (m: MapRecord) => MapDraft, summary: string) => Promise<void>;

export function MapPage() {
  const { id = '' } = useParams();
  const map = useLiveQuery(() => getMap(id), [id]);
  const image = useLiveQuery(() => (map?.imageId ? getImage(map.imageId) : undefined), [map?.imageId]);
  const campaign = useLiveQuery(() => (map?.campaignId ? getCampaign(map.campaignId) : undefined), [map?.campaignId]);
  const allMaps = useLiveQuery(() => listMaps(), []);
  const backlinks = useLiveQuery(() => mapBacklinks(id), [id, map?.rev]);
  const url = useFileUrl(map?.fileId);
  const [view, setView] = useState<MapView>('mestre');
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [activeLayer, setActiveLayer] = useState('');
  const confirm = useConfirm();
  const navigate = useNavigate();
  const queue = useRef(Promise.resolve());

  if (map === undefined) return null;
  if (!map) return <EmptyState title="Mapa não encontrado" actions={<Link to="/mapas">Voltar aos mapas</Link>} />;

  const commit: MapCommit = (fn, summary) => {
    queue.current = queue.current.then(async () => {
      const cur = (await getMap(id)) ?? map;
      try {
        await saveMap(fn(cur), summary);
      } catch (e) {
        notify.warning((e as Error).message);
      }
    });
    return queue.current;
  };

  const layerId = map.layers.some((l) => l.id === activeLayer) ? activeLayer : map.layers[0]!.id;
  const markers = visibleMarkers(map, view);
  const sel = map.markers.find((m) => m.id === selected && markers.some((x) => x.id === m.id));
  const parent = allMaps?.find((m) => m.id === map.parentId);
  const children = (allMaps ?? []).filter((m) => m.parentId === map.id);
  const isPlayers = view === 'jogadores';

  return (
    <>
      <PageHeader
        eyebrow={[parent ? `Dentro de ${parent.name}` : 'Mapa', campaign?.name].filter(Boolean).join(' · ')}
        title={map.name}
        subtitle={isPlayers ? 'Visão dos jogadores: só o que é público.' : `${map.markers.length} marcador(es) · ${map.layers.length} camada(s) · mapa ${VISIBILITY_LABEL[map.visibility].toLowerCase()}`}
        actions={
          <>
            {parent && (
              <Button icon="chevronUp" onClick={() => navigate(`/mapas/${parent.id}`)}>
                {parent.name}
              </Button>
            )}
            <Button
              variant="ghost"
              icon="trash"
              onClick={async () => {
                if (!(await confirm({ title: 'Excluir mapa', message: <p>“{map.name}” será removido (a imagem continua na biblioteca; pode ser desfeito pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
                await deleteMap(map);
                navigate('/mapas');
              }}
            >
              Excluir
            </Button>
          </>
        }
      />
      {!image && image !== undefined && <p className={s.muted}>A imagem deste mapa foi excluída da biblioteca. Restaure-a pelo histórico ou crie outro mapa.</p>}
      {isPlayers && map.visibility !== 'publico' && (
        <p className={s.muted}>
          <Badge tone="warning">atenção</Badge> Este mapa está marcado como “{VISIBILITY_LABEL[map.visibility]}”.
        </p>
      )}
      <div className={s.layout}>
        <MapViewer
          src={url}
          width={map.width || image?.width || 1000}
          height={map.height || image?.height || 1000}
          markers={markers}
          layers={map.layers}
          selectedId={sel?.id ?? null}
          editing={editing && !isPlayers}
          onSelect={setSelected}
          onAdd={(x, y) => {
            const m = newMarker(layerId, x, y, { label: `Marcador ${map.markers.length + 1}` });
            void commit((c) => ({ ...c, markers: [...c.markers, m] }), 'Marcador criado').then(() => setSelected(m.id));
          }}
          onMove={(mid, x, y) => void commit((c) => ({ ...c, markers: c.markers.map((k) => (k.id === mid ? { ...k, x, y } : k)) }), 'Marcador movido')}
          toolbar={
            <>
              <Select aria-label="Visão" value={view} onChange={(e) => setView(e.target.value as MapView)} style={{ width: 'auto' }}>
                <option value="mestre">Visão do mestre</option>
                <option value="jogadores">Visão dos jogadores</option>
              </Select>
              {!isPlayers && (
                <Button size="sm" variant={editing ? 'primary' : 'ghost'} icon="edit" onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
                  {editing ? 'Editando: clique no mapa' : 'Editar marcadores'}
                </Button>
              )}
            </>
          }
        />
        <aside className={s.panel} aria-label="Detalhes do mapa">
          {sel ? (
            <MarkerPanel key={sel.id} map={map} marker={sel} readOnly={isPlayers} commit={commit} onClose={() => setSelected(null)} onRemove={() => void commit((c) => removeMarker(c, sel.id), 'Marcador removido').then(() => setSelected(null))} />
          ) : (
            <>
              {!isPlayers && <MapInfo map={map} allMaps={allMaps ?? []} commit={commit} />}
              <Layers map={map} readOnly={isPlayers} activeLayer={layerId} setActiveLayer={setActiveLayer} commit={commit} />
              <section>
                <h2 className={s.panelTitle}>Marcadores</h2>
                {!markers.length && <p className={s.muted}>{isPlayers ? 'Nenhum marcador público.' : 'Clique em “Editar marcadores” e depois no mapa.'}</p>}
                <ul className={s.list}>
                  {markers.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => setSelected(m.id)}>
                        {m.label || '(sem nome)'}
                      </button>
                      {!isPlayers && m.visibility !== 'publico' && <span className={s.muted}> · {VISIBILITY_LABEL[m.visibility]}</span>}
                    </li>
                  ))}
                </ul>
              </section>
              {(children.length > 0 || (!isPlayers && (backlinks?.length ?? 0) > 0)) && (
                <section>
                  <h2 className={s.panelTitle}>Relações</h2>
                  <ul className={s.list}>
                    {children.map((c) => (
                      <li key={c.id}>
                        Submapa: <Link to={`/mapas/${c.id}`}>{c.name}</Link>
                      </li>
                    ))}
                    {!isPlayers &&
                      (backlinks ?? []).map((b) => (
                        <li key={b.marker.id}>
                          Apontado por <Link to={`/mapas/${b.map.id}`}>{b.map.name}</Link> › {b.marker.label || 'marcador'}
                        </li>
                      ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}

function MapInfo({ map, allMaps, commit }: { map: MapRecord; allMaps: MapRecord[]; commit: MapCommit }) {
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const [name, setName] = useState(map.name);
  const [description, setDescription] = useState(map.description);
  const descendants = (id: string): string[] => allMaps.filter((m) => m.parentId === id).flatMap((m) => [m.id, ...descendants(m.id)]);
  const blocked = new Set([map.id, ...descendants(map.id)]);
  return (
    <section style={{ display: 'grid', gap: 'var(--space-2)' }}>
      <h2 className={s.panelTitle}>Mapa</h2>
      <Field label="Nome" htmlFor="map-name">
        <TextInput id="map-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== map.name && void commit((c) => ({ ...c, name: name.trim() }), 'Mapa renomeado')} />
      </Field>
      <Field label="Visibilidade do mapa" htmlFor="map-vis">
        <Select id="map-vis" value={map.visibility} onChange={(e) => void commit((c) => ({ ...c, visibility: e.target.value as Visibility }), 'Visibilidade do mapa')}>
          {(Object.keys(VISIBILITY_LABEL) as Visibility[]).map((v) => (
            <option key={v} value={v}>
              {VISIBILITY_LABEL[v]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Campanha" htmlFor="map-camp">
        <Select id="map-camp" value={map.campaignId ?? ''} onChange={(e) => void commit((c) => ({ ...c, campaignId: e.target.value || undefined }), 'Campanha do mapa')}>
          <option value="">Nenhuma</option>
          {(campaigns ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Dentro do mapa" htmlFor="map-parent">
        <Select id="map-parent" value={map.parentId ?? ''} onChange={(e) => void commit((c) => ({ ...c, parentId: e.target.value || undefined }), 'Mapa pai alterado')}>
          <option value="">—</option>
          {allMaps
            .filter((m) => !blocked.has(m.id))
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Descrição" htmlFor="map-desc">
        <TextArea id="map-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => description !== map.description && void commit((c) => ({ ...c, description }), 'Descrição do mapa')} />
      </Field>
      <Link to={`/imagens?imagem=${map.imageId}`} className={s.muted}>
        Ver imagem na biblioteca
      </Link>
    </section>
  );
}

function Layers({ map, readOnly, activeLayer, setActiveLayer, commit }: { map: MapRecord; readOnly: boolean; activeLayer: string; setActiveLayer: (id: string) => void; commit: MapCommit }) {
  const upd = (id: string, patch: Partial<MapRecord['layers'][number]>, summary: string) => void commit((c) => ({ ...c, layers: c.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }), summary);
  const layers = readOnly ? map.layers.filter((l) => l.visibility === 'publico') : map.layers;
  return (
    <section style={{ display: 'grid', gap: 'var(--space-2)' }}>
      <h2 className={s.panelTitle}>
        Camadas
        {!readOnly && (
          <Button size="sm" variant="ghost" icon="plus" onClick={() => void commit((c) => ({ ...c, layers: [...c.layers, newLayer(`Camada ${c.layers.length + 1}`)] }), 'Camada criada')}>
            Camada
          </Button>
        )}
      </h2>
      {layers.map((l) => (
        <div key={l.id} className={s.layer}>
          <input type="checkbox" checked={l.visible} aria-label={`Mostrar ${l.name}`} onChange={(e) => upd(l.id, { visible: e.target.checked }, `Camada ${l.name} ${e.target.checked ? 'exibida' : 'oculta'}`)} />
          {readOnly ? (
            <span className={s.layerName}>{l.name}</span>
          ) : (
            <>
              <input type="radio" name="active-layer" checked={l.id === activeLayer} onChange={() => setActiveLayer(l.id)} aria-label={`Novos marcadores em ${l.name}`} title="Novos marcadores entram nesta camada" />
              <input type="color" value={l.color} aria-label={`Cor de ${l.name}`} onChange={(e) => upd(l.id, { color: e.target.value }, `Cor da camada ${l.name}`)} />
              <LayerName name={l.name} onSave={(n) => upd(l.id, { name: n }, 'Camada renomeada')} />
              <Select aria-label={`Visibilidade de ${l.name}`} value={l.visibility} onChange={(e) => upd(l.id, { visibility: e.target.value as Visibility }, `Visibilidade da camada ${l.name}`)} style={{ width: 'auto' }}>
                {(Object.keys(VISIBILITY_LABEL) as Visibility[]).map((v) => (
                  <option key={v} value={v}>
                    {VISIBILITY_LABEL[v]}
                  </option>
                ))}
              </Select>
              <Button
                size="sm"
                variant="ghost"
                icon="x"
                iconOnly
                disabled={map.layers.length <= 1}
                onClick={() => {
                  const target = map.layers.find((x) => x.id !== l.id)!;
                  void commit((c) => removeLayer(c, l.id, target.id), `Camada ${l.name} removida (marcadores foram para ${target.name})`);
                }}
              >
                Remover camada {l.name}
              </Button>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

function LayerName({ name, onSave }: { name: string; onSave: (n: string) => void }) {
  const [v, setV] = useState(name);
  return <TextInput className={s.layerName} aria-label="Nome da camada" value={v} maxLength={80} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== name && onSave(v.trim())} />;
}
