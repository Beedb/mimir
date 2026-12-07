import { Link } from 'react-router-dom';
import type { DocumentRecord } from '@/core/database/types';
import { FORMAT_ICON, formatLabel } from '@/core/documents/formats';
import { Button, Card, Icon } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { formatBytes, formatDateTime } from '@/shared/utilities/ids';
import s from '../documents.module.css';

export function DocumentCard({
  doc,
  favorite,
  onToggleFavorite,
  view,
  selectable,
  selected,
  onSelect,
}: {
  doc: DocumentRecord;
  favorite: boolean;
  onToggleFavorite: () => void;
  view: 'grade' | 'lista';
  selectable: boolean;
  selected: boolean;
  onSelect: (v: boolean) => void;
}) {
  const progress = doc.positions?.[doc.primaryVersionId]?.progress;
  return (
    <Card className={cx(s.card, view === 'lista' && s.cardRow, selected && s.cardSelected)}>
      <div className={s.cardHead}>
        {selectable && (
          <input type="checkbox" className={s.check} aria-label={`Selecionar ${doc.title}`} checked={selected} onChange={(e) => onSelect(e.target.checked)} />
        )}
        <span className={s.formatIcon} aria-hidden>
          <Icon name={FORMAT_ICON[doc.format]} size={22} />
          <span>{formatLabel(doc.format)}</span>
        </span>
        {view === 'grade' && (
          <div className={s.cardActions}>
            <Button size="sm" variant="ghost" iconOnly icon="star" aria-pressed={favorite} title={favorite ? 'Remover dos favoritos' : 'Favoritar'} onClick={onToggleFavorite}>
              {favorite ? 'Remover dos favoritos' : 'Favoritar'}
            </Button>
            <Link to={`/documentos/${doc.id}`} className={s.iconLink} title="Detalhes, versões e exportação" aria-label={`Detalhes de ${doc.title}`}>
              <Icon name="info" size={18} />
            </Link>
          </div>
        )}
      </div>
      <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
        <h3 className={s.cardTitle}>
          {selectable ? (
            <button type="button" className={s.cardLink} style={{ background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }} onClick={() => onSelect(!selected)}>
              {doc.title}
            </button>
          ) : (
            <Link className={s.cardLink} to={`/documentos/${doc.id}/ler`}>
              {doc.title}
            </Link>
          )}
        </h3>
        <div className={s.meta}>
          <span>{formatBytes(doc.size)}</span>
          {doc.versionCount > 1 && <span>{doc.versionCount} versões</span>}
          {doc.author && <span>{doc.author}</span>}
          {doc.lastOpenedAt && <span title="Última leitura">Lido em {formatDateTime(doc.lastOpenedAt)}</span>}
        </div>
        {doc.tags.length > 0 && (
          <div className={s.tags}>
            {doc.tags.slice(0, 5).map((t) => (
              <span key={t} className={s.tag}>
                {t}
              </span>
            ))}
          </div>
        )}
        {progress !== undefined && progress > 0 && (
          <div className={s.progress} title={`${Math.round(progress * 100)}% lido`}>
            <i style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }} />
          </div>
        )}
      </div>
      {view === 'lista' && (
        <div className={s.cardActions}>
          <Button size="sm" variant="ghost" iconOnly icon="star" aria-pressed={favorite} onClick={onToggleFavorite}>
            {favorite ? 'Remover dos favoritos' : 'Favoritar'}
          </Button>
          <Link to={`/documentos/${doc.id}`} className={s.iconLink} title="Detalhes, versões e exportação" aria-label={`Detalhes de ${doc.title}`}>
            <Icon name="info" size={18} />
          </Link>
        </div>
      )}
    </Card>
  );
}
