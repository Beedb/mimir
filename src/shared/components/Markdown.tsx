import { useMemo } from 'react';
import { renderMarkdown } from '@/core/validation/sanitize';
import { cx } from '@/shared/utilities/cx';

/** Renderiza Markdown sanitizado (seguro para conteúdo de pacotes). */
export function Markdown({ source, className }: { source: string; className?: string }) {
  const html = useMemo(() => renderMarkdown(source), [source]);
  return <div className={cx('prose', className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
