import type { ResolvedContent } from '@/core/packages/repository';
import { entryTypeLabel } from '@/systems/registry';
import { Badge, CardLink, OriginBadge } from '@/shared/components/uiAll';
import s from '../library.module.css';

export function SubjectCard({ content, showOrigin }: { content: ResolvedContent; showOrigin: boolean }) {
  const e = content.data;
  const img = e.image && e.image.startsWith('data:image/') ? e.image : undefined;
  return (
    <CardLink to={`/regras/${content.system}/assunto/${encodeURIComponent(content.uid)}`} className={s.subjectCard} ornate={content.origin === 'official'}>
      {img ? <img src={img} alt="" className={s.subjectImage} loading="lazy" /> : <span />}
      <div className={s.subjectBody}>
        <span className={s.subjectType}>{entryTypeLabel(content.system, content.type)}</span>
        <h3 className={s.subjectTitle}>{e.title}</h3>
        {e.summary && <p className={s.subjectSummary}>{e.summary}</p>}
        {(showOrigin && content.origin !== 'official') || content.replaces ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {showOrigin && content.origin !== 'official' && <OriginBadge origin={content.origin} />}
            {content.replaces && <Badge icon="layers">Substitui o original</Badge>}
          </div>
        ) : null}
      </div>
    </CardLink>
  );
}
