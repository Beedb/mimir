import { PortraitImg } from '@/modules/images/Portrait';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { NpcDraft } from '@/core/npcs/repository';
import { NPC_KIND_LABEL } from '@/core/npcs/types';
import { Badge } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { statFields } from '../helpers';
import s from '../npcs.module.css';

/** Texto corrido sem marcações de Markdown (para resumos). */
export function plainText(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cartão de NPC: compacto (lista) ou detalhado (com estatísticas). */
export function NpcCard({ npc, detailed, broken, campaignName, actions }: { npc: NpcDraft; detailed?: boolean; broken?: boolean; campaignName?: string; actions?: ReactNode }) {
  const fields = statFields(npc.system);
  const stats = fields.filter((f) => npc.stats[f.key] !== undefined && npc.stats[f.key] !== '');
  const extra = Object.keys(npc.stats).filter((k) => !fields.some((f) => f.key === k) && npc.stats[k] !== '');
  const shortStats = stats.filter((f) => f.kind !== 'longtext').slice(0, detailed ? 50 : 4);
  return (
    <article className={cx(s.card, npc.kind === 'inimigo' && s.cardEnemy)}>
      <Link to={`/npcs/${npc.id}`} className={s.cardHead}>
        <PortraitImg record={npc} className={s.portrait} fallback={<span className={s.portrait} aria-hidden="true">{(npc.name || '?').slice(0, 1).toUpperCase()}</span>} />
        <span>
          <span className={s.name}>{npc.name}</span>
          {(npc.concept || npc.role) && <span className={s.meta}>{[npc.concept, npc.role].filter(Boolean).join(' · ')}</span>}
        </span>
      </Link>
      <div className={s.badges}>
        <Badge tone={npc.kind === 'inimigo' ? 'warning' : 'default'}>{NPC_KIND_LABEL[npc.kind]}</Badge>
        {npc.mode === 'avancada' && <Badge tone="accent">Ficha avançada</Badge>}
        {npc.linkedTo && <Badge title="Exibe os dados do original">{npc.linkedTo.type === 'conteudo' ? 'vínculo com pacote' : 'vínculo'}</Badge>}
        {broken && <Badge tone="invalid">original ausente</Badge>}
        {campaignName !== undefined && <Badge>{campaignName || 'Biblioteca pessoal'}</Badge>}
        {npc.attitude && <Badge>{npc.attitude}</Badge>}
      </div>
      {shortStats.length > 0 && (
        <dl className={s.statGrid}>
          {shortStats.map((f) => (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>{String(npc.stats[f.key])}</dd>
            </div>
          ))}
        </dl>
      )}
      {detailed && (
        <>
          {stats
            .filter((f) => f.kind === 'longtext')
            .map((f) => (
              <dl key={f.key} className={s.statGrid}>
                <div className={s.statWide}>
                  <dt>{f.label}</dt>
                  <dd>{String(npc.stats[f.key])}</dd>
                </div>
              </dl>
            ))}
          {extra.length > 0 && (
            <dl className={s.statGrid}>
              {extra.map((k) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{String(npc.stats[k])}</dd>
                </div>
              ))}
            </dl>
          )}
          {npc.abilities.length > 0 && <p className={s.meta}>Habilidades: {npc.abilities.map((a) => a.name).join(', ')}</p>}
          {npc.location && <p className={s.meta}>Local: {npc.location}</p>}
          {npc.description && <p className={s.desc}>{plainText(npc.description).slice(0, 400)}</p>}
        </>
      )}
      {npc.tags.length > 0 && (
        <div className={s.badges}>
          {npc.tags.map((t) => (
            <Badge key={t}>#{t}</Badge>
          ))}
        </div>
      )}
      {actions && <div className={s.actions}>{actions}</div>}
    </article>
  );
}
