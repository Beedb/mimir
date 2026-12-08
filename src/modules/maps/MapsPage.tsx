/**
 * Lista de mapas (por campanha ou todos) e criação a partir de uma imagem da
 * biblioteca (ou de um arquivo novo, que entra na biblioteca).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { listCampaigns } from '@/core/campaigns/repository';
import { addImage, getImage, listImages } from '@/core/images/repository';
import type { ImageRecord } from '@/core/images/types';
import { listMaps, newMap, saveMap } from '@/core/maps/repository';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Dialog, EmptyState, Field, FileDrop, PageHeader, SearchInput, Select, TextInput } from '@/shared/components/uiAll';
import { browserProbe } from '@/modules/images/hooks';
import { ImageTile } from '@/modules/images/ImagesPage';
import s from './maps.module.css';

export function MapsPage() {
  const [params, setParams] = useSearchParams();
  const scope = params.get('campanha') ?? '';
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const maps = useLiveQuery(() => listMaps(scope ? { campaignId: scope } : {}), [scope]);
  const images = useLiveQuery(() => listImages(), []);
  const [query, setQuery] = useState('');
  const preset = params.get('novo');
  const [creating, setCreating] = useState(preset !== null);
  const q = query.trim().toLowerCase();
  const list = (maps ?? []).filter((m) => !q || m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q));
  const thumbOf = (id: string) => images?.find((i) => i.id === id)?.thumb;

  return (
    <>
      <PageHeader
        eyebrow="Mestre"
        title="Mapas"
        subtitle="Mapas com zoom, camadas e marcadores ligados a outros mapas, NPCs, personagens, combates e regras. Visão do mestre ou dos jogadores."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            Novo mapa
          </Button>
        }
      />
      <div className={s.toolbar}>
        <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} label="Pesquisar mapas" />
        <Field label="Campanha" htmlFor="mp-scope">
          <Select id="mp-scope" value={scope} onChange={(e) => setParams(e.target.value ? { campanha: e.target.value } : {}, { replace: true })}>
            <option value="">Todos os mapas</option>
            {(campaigns ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {maps && !maps.length && (
        <EmptyState icon="map" title="Nenhum mapa ainda" actions={<Button icon="plus" onClick={() => setCreating(true)}>Novo mapa</Button>}>
          Use uma imagem da biblioteca ou importe uma nova.
        </EmptyState>
      )}
      <div className={s.grid}>
        {list.map((m) => {
          const camp = campaigns?.find((c) => c.id === m.campaignId);
          const parent = maps?.find((x) => x.id === m.parentId);
          return (
            <a key={m.id} href={`#/mapas/${m.id}`} className={s.card}>
              {thumbOf(m.imageId) ? <img className={s.cardImg} src={thumbOf(m.imageId)} alt="" /> : <span className={s.cardImg} />}
              <span className={s.cardName}>{m.name}</span>
              <span className={s.muted}>
                {[camp?.name, parent ? `dentro de ${parent.name}` : '', `${m.markers.length} marcador(es)`].filter(Boolean).join(' · ')}
              </span>
              {!images?.some((i) => i.id === m.imageId) && images && <Badge tone="warning">imagem ausente</Badge>}
            </a>
          );
        })}
      </div>
      <NewMapDialog
        open={creating}
        onClose={() => {
          setCreating(false);
          if (preset !== null) {
            const p = new URLSearchParams(params);
            p.delete('novo');
            setParams(p, { replace: true });
          }
        }}
        campaignId={scope}
        presetImage={preset || ''}
      />
    </>
  );
}

function NewMapDialog({ open, onClose, campaignId, presetImage }: { open: boolean; onClose: () => void; campaignId: string; presetImage: string }) {
  const navigate = useNavigate();
  const campaigns = useLiveQuery(() => listCampaigns(), []);
  const images = useLiveQuery(() => listImages(), []);
  const maps = useLiveQuery(() => listMaps(), []);
  const presetName = images?.find((i) => i.id === presetImage)?.name ?? '';
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? presetName;
  const [campaign, setCampaign] = useState(campaignId);
  const [parent, setParent] = useState('');
  const [imageId, setImageId] = useState(presetImage);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const pick = (images ?? []).filter((i) => !q || i.name.toLowerCase().includes(q) || i.tags.some((t) => t.includes(q)) || i.folderId.toLowerCase().includes(q));
  const upload = async (files: File[]) => {
    try {
      const r = await addImage(files[0]!, files[0]!.name, browserProbe, { folder: 'Mapas', tags: ['mapa'] });
      const img: ImageRecord = r.status === 'criada' ? r.image : r.existing;
      if (r.status === 'duplicada') notify.info(`Essa imagem já estava na biblioteca ("${img.name}").`);
      setImageId(img.id);
      if (!name) setName(img.name);
    } catch (e) {
      notify.error((e as Error).message);
    }
  };
  const create = async () => {
    const img = imageId ? await getImage(imageId) : undefined;
    if (!img) return notify.warning('Escolha ou importe uma imagem.');
    try {
      const m = await saveMap(newMap(img, { name: name.trim() || img.name, campaignId: campaign || undefined, parentId: parent || undefined }), `Mapa "${name.trim() || img.name}" criado`, 'criar');
      onClose();
      navigate(`/mapas/${m.id}`);
    } catch (e) {
      notify.error((e as Error).message);
    }
  };
  return (
    <Dialog
      title="Novo mapa"
      open={open}
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="map" onClick={create} disabled={!imageId}>
            Criar
          </Button>
        </>
      }
    >
      <Field label="Nome" htmlFor="nm-name">
        <TextInput id="nm-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="Ex.: Vale das Brumas" />
      </Field>
      <div className={s.toolbar}>
        <Field label="Campanha" htmlFor="nm-camp">
          <Select id="nm-camp" value={campaign} onChange={(e) => setCampaign(e.target.value)}>
            <option value="">Nenhuma</option>
            {(campaigns ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Dentro do mapa" htmlFor="nm-parent" help="Opcional (ex.: cidade dentro do reino).">
          <Select id="nm-parent" value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">—</option>
            {(maps ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <FileDrop accept="image/*" onFiles={(f) => void upload(f)}>
        <span>Importar uma imagem nova (vai para a biblioteca, pasta “Mapas”)</span>
      </FileDrop>
      {(images ?? []).length > 0 && (
        <>
          <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} label="Pesquisar na biblioteca" />
          <div className={s.grid} style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', maxHeight: '40vh', overflow: 'auto' }}>
            {pick.map((i) => (
              <ImageTile
                key={i.id}
                image={i}
                selected={i.id === imageId}
                onOpen={() => {
                  setImageId(i.id);
                  if (!name) setName(i.name);
                }}
              />
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
