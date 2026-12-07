/**
 * Renderização segura de Markdown vindo de pacotes (dados não confiáveis).
 * O HTML gerado passa pelo DOMPurify com lista restrita de tags/atributos.
 */
import DOMPurify from 'dompurify';
import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: false });

const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'strong', 'em', 'b', 'i', 'u', 's', 'del', 'blockquote', 'code', 'pre',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'a', 'img', 'sup', 'sub', 'span', 'small',
];
const ALLOWED_ATTR = ['href', 'title', 'alt', 'src', 'colspan', 'rowspan', 'align'];

export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown ?? '', { async: false }) as string;
  return sanitizeHtml(html);
}

export function sanitizeHtml(html: string): string {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#|data:image\/(?:png|jpe?g|webp|gif);base64,)/i,
  });
  return String(clean);
}

const DOCUMENT_TAGS = [
  ...ALLOWED_TAGS,
  'div', 'section', 'article', 'aside', 'header', 'footer', 'nav', 'figure', 'figcaption', 'caption',
  'colgroup', 'col', 'tfoot', 'dl', 'dt', 'dd', 'mark', 'abbr', 'cite', 'q', 'kbd', 'samp', 'var', 'ins',
];
const DOCUMENT_ATTR = [...ALLOWED_ATTR, 'id', 'width', 'height', 'start', 'reversed', 'type'];

/**
 * Sanitização de HTML vindo de documentos importados (EPUB, DOCX, ODT).
 * Permite ids (prefixados contra DOM clobbering) e imagens blob:/data:,
 * descarta estilos, scripts, formulários, iframes e manipuladores de evento.
 */
export function sanitizeDocumentHtml(html: string): string {
  return String(
    DOMPurify.sanitize(html, {
      ALLOWED_TAGS: DOCUMENT_TAGS,
      ALLOWED_ATTR: DOCUMENT_ATTR,
      ALLOW_DATA_ATTR: false,
      SANITIZE_NAMED_PROPS: true,
      ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#|blob:|data:image\/(?:png|jpe?g|webp|gif);base64,)/i,
    }),
  );
}
