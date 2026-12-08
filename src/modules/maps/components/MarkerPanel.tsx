/**
 * Painel do marcador: nome, nota, ícone, cor, camada, visibilidade e relações
 * (outros mapas e marcadores, NPCs, personagens, combates, regras, links).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { listCharacters } from '@/core/characters/repository';
import { listCombats } from '@/core/combat/repository';
import { listMaps } from '@/core/maps/repository';
import { MARKER_ICON_LABEL, MARKER_ICONS, VISIBILITY_LABEL, type MapMarker, type MapRecord, type MarkerIcon, type MarkerLink, type Visibility } from '@/core/maps/types';
import { listNpcs } from '@/core/npcs/repository';
import { notify } from '@/core/notifications/notify';
import { listSystems } from '@/systems/registry';
import { Badge, Button, Field, Markdown, Select, TextArea, TextInput } from '@/shared/components/uiAll';
import type { MapCommit } from '../MapPage';
import s from '../maps.module.css';

type LinkType = MarkerLink['type'];
const LINK_LABEL: Record<LinkType, string> = { mapa: 'Mapa', marcador: 'Marcador deste mapa', npc: 'NPC', personagem: 'Personagem', combate: 'Combate', regra: 'Regra (assunto)', url: 'Link externo' };

export function MarkerPanel({ map, marker: m, readOnly, commit, onClose, onRemove }: { map: MapRecord; marker: MapMarker; readOnly: boolean; commit: MapCommit; onClose: () => void; onRemove: () => void }) {
  const [label, setLabel] = useState(m.label);
  const [note, setNote] = useState(m.note);
  const upd = (patch: Partial<MapMarker>, summary: string) => void commit((c) => ({ ...c, markers: c.markers.map((k) => (k.id === m.id ? { ...k, ...patch } : k)) }), summary);

  return (
    <section style={{ display: 'grid', gap: 'var(--space-2)' }}>
      <h2 className={s.panelTitle}>
        {readOnly ? m.label || 'Marcador' : 'Marcador'}
        <Button size="sm" variant="ghost" icon="x" iconOnly onClick={onClose}>
          Fechar marcador
        </Button>
      </h2>
      {readOnly ? (
        m.note && <Markdown source={m.note} />
      ) : (
        <>
          <Field label="Nome" htmlFor="mk-label">
            <TextInput id="mk-label" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== m.label && upd({ label: label.trim() }, 'Marcador renomeado')} />
          </Field>
          <Field label="Nota (Markdown)" htmlFor="mk-note">
            <TextArea id="mk-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== m.note && upd({ note }, `Nota de ${m.label || 'marcador'}`)} />
          </Field>
          <div className={s.toolbar} style={{ marginBottom: 0 }}>
            <Field label="Ícone" htmlFor="mk-icon">
              <Select id="mk-icon" value={m.icon} onChange={(e) => upd({ icon: e.target.value as MarkerIcon }, 'Ícone do marcador')}>
                {MARKER_ICONS.map((i) => (
                  <option key={i} value={i}>
                    {MARKER_ICON_LABEL[i]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cor" htmlFor="mk-color">
              <input id="mk-color" type="color" value={m.color || map.layers.find((l) => l.id === m.layerId)?.color || '#c9a227'} onChange={(e) => upd({ color: e.target.value }, 'Cor do marcador')} />
            </Field>
          </div>
          <Field label="Visibilidade" htmlFor="mk-vis" help="Jogadores só veem marcadores públicos em camadas públicas.">
            <Select id="mk-vis" value={m.visibility} onChange={(e) => upd({ visibility: e.target.value as Visibility }, 'Visibilidade do marcador')}>
              {(Object.keys(VISIBILITY_LABEL) as Visibility[]).map((v) => (
                <option key={v} value={v}>
                  {VISIBILITY_LABEL[v]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Camada" htmlFor="mk-layer">
            <Select id="mk-layer" value={m.layerId} onChange={(e) => upd({ layerId: e.target.value }, 'Camada do marcador')}>
              {map.layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
      <LinksView map={map} marker={m} readOnly={readOnly} upd={upd} />
      {!readOnly && (
        <Button variant="danger" size="sm" icon="trash" onClick={onRemove}>
          Remover marcador
        </Button>
      )}
    </section>
  );
}

function LinksView({ map, marker: m, readOnly, upd }: { map: MapRecord; marker: MapMarker; readOnly: boolean; upd: (p: Partial<MapMarker>, summary: string) => void }) {
  const maps = useLiveQuery(() => listMaps(), []);
  const npcs = useLiveQuery(() => listNpcs(), []);
  const chars = useLiveQuery(() => listCharacters(), []);
  const combats = useLiveQuery(() => listCombats(), []);
  const [type, setType] = useState<LinkType>('mapa');
  const [target, setTarget] = useState('');
  const [system, setSystem] = useState(listSystems()[0]?.id ?? '');

  const options: { id: string; label: string }[] =
    type === 'mapa'
      ? (maps ?? []).filter((x) => x.id !== map.id).map((x) => ({ id: x.id, label: x.name }))
      : type === 'marcador'
        ? map.markers.filter((x) => x.id !== m.id).map((x) => ({ id: x.id, label: x.label || '(sem nome)' }))
        : type === 'npc'
          ? (npcs ?? []).map((x) => ({ id: x.id, label: x.name }))
          : type === 'personagem'
            ? (chars ?? []).map((x) => ({ id: x.id, label: x.name }))
            : type === 'combate'
              ? (combats ?? []).map((x) => ({ id: x.id, label: x.name }))
              : [];

  const describe = (l: MarkerLink): { label: string; to?: string; href?: string; missing?: boolean } => {
    switch (l.type) {
      case 'mapa': {
        const x = maps?.find((y) => y.id === l.id);
        return { label: x?.name ?? 'mapa removido', to: `/mapas/${l.id}`, missing: !!maps && !x };
      }
      case 'marcador': {
        const x = map.markers.find((y) => y.id === l.id);
        return { label: x?.label || 'marcador', missing: !x };
      }
      case 'npc': {
        const x = npcs?.find((y) => y.id === l.id);
        return { label: x?.name ?? 'NPC removido', to: `/npcs/${l.id}`, missing: !!npcs && !x };
      }
      case 'personagem': {
        const x = chars?.find((y) => y.id === l.id);
        return { label: x?.name ?? 'personagem removido', to: `/personagens/${l.id}`, missing: !!chars && !x };
      }
      case 'combate': {
        const x = combats?.find((y) => y.id === l.id);
        return { label: x?.name ?? 'combate removido', to: `/combate/${l.id}`, missing: !!combats && !x };
      }
      case 'regra':
        return { label: l.uid, to: `/regras/${l.system}/assunto/${encodeURIComponent(l.uid)}` };
      case 'url':
        return { label: l.url.replace(/^https?:\/\//, ''), href: l.url };
    }
  };
  // Jogadores só seguem ligações para mapas e links externos (o resto é material do mestre).
  const links = readOnly ? m.links.filter((l) => l.type === 'mapa' || l.type === 'url' || l.type === 'regra') : m.links;

  const add = () => {
    let link: MarkerLink | null = null;
    const t = target.trim();
    if (type === 'url') {
      if (!/^https?:\/\/\S+$/i.test(t)) return notify.warning('Use um endereço que comece com http:// ou https://.');
      link = { type: 'url', url: t };
    } else if (type === 'regra') {
      if (!t) return notify.warning('Informe o identificador (uid) do assunto.');
      link = { type: 'regra', system, uid: t };
    } else {
      if (!t) return notify.warning('Escolha o destino.');
      link = { type, id: t } as MarkerLink;
    }
    if (m.links.some((l) => JSON.stringify(l) === JSON.stringify(link))) return notify.info('Essa ligação já existe.');
    upd({ links: [...m.links, link] }, `Ligação em ${m.label || 'marcador'}`);
    setTarget('');
  };

  return (
    <div className={s.links}>
      <strong>Ligações</strong>
      {!links.length && <span className={s.muted}>Nenhuma.</span>}
      {links.map((l) => {
        const d = describe(l);
        const i = m.links.indexOf(l);
        return (
          <div key={i} className={s.linkRow}>
            <Badge>{LINK_LABEL[l.type].split(' ')[0]!}</Badge>
            {d.to ? <Link to={d.to}>{d.label}</Link> : d.href ? (
              <a href={d.href} target="_blank" rel="noopener noreferrer">
                {d.label}
              </a>
            ) : (
              <span>{d.label}</span>
            )}
            {d.missing && <Badge tone="warning">ausente</Badge>}
            {!readOnly && (
              <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => upd({ links: m.links.filter((_, j) => j !== i) }, 'Ligação removida')}>
                Remover ligação
              </Button>
            )}
          </div>
        );
      })}
      {!readOnly && (
        <div className={s.toolbar} style={{ marginBottom: 0 }}>
          <Select
            aria-label="Tipo de ligação"
            value={type}
            onChange={(e) => {
              setType(e.target.value as LinkType);
              setTarget('');
            }}
            style={{ width: 'auto' }}
          >
            {(Object.keys(LINK_LABEL) as LinkType[]).map((k) => (
              <option key={k} value={k}>
                {LINK_LABEL[k]}
              </option>
            ))}
          </Select>
          {type === 'regra' && (
            <Select aria-label="Sistema" value={system} onChange={(e) => setSystem(e.target.value)} style={{ width: 'auto' }}>
              {listSystems().map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          )}
          {type === 'url' || type === 'regra' ? (
            <TextInput aria-label={type === 'url' ? 'Endereço' : 'uid do assunto'} value={target} onChange={(e) => setTarget(e.target.value)} placeholder={type === 'url' ? 'https://…' : 'uid do assunto'} maxLength={500} />
          ) : (
            <Select aria-label="Destino" value={target} onChange={(e) => setTarget(e.target.value)} style={{ width: 'auto', maxWidth: '100%' }}>
              <option value="">— escolha —</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" icon="link" onClick={add}>
            Ligar
          </Button>
        </div>
      )}
    </div>
  );
}
