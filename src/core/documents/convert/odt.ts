/**
 * Conversão de ODT (OpenDocument Text) para HTML estruturado: títulos,
 * parágrafos, listas, tabelas, negrito/itálico/sublinhado, links, notas e
 * imagens. O resultado é sanitizado antes da exibição.
 */
import { extractZip } from '../zip';
import { imageMimeFromName } from '../formats';
import { escapeHtml, htmlToFlow, type FlowDocument } from './flow';

const NS = {
  text: 'urn:oasis:names:tc:opendocument:xmlns:text:1.0',
  table: 'urn:oasis:names:tc:opendocument:xmlns:table:1.0',
  style: 'urn:oasis:names:tc:opendocument:xmlns:style:1.0',
  fo: 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0',
  xlink: 'http://www.w3.org/1999/xlink',
  office: 'urn:oasis:names:tc:opendocument:xmlns:office:1.0',
};

interface TextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

function base64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function odtToHtml(data: Uint8Array | Blob): Promise<{ html: string; title?: string }> {
  const entries = await extractZip(data, (p) => p === 'content.xml' || p === 'styles.xml' || p === 'meta.xml' || p.startsWith('Pictures/'));
  const files = new Map(entries.map((e) => [e.path, e.data]));
  const content = files.get('content.xml');
  if (!content) throw new Error('ODT sem content.xml.');
  const dec = new TextDecoder();
  const doc = new DOMParser().parseFromString(dec.decode(content), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('content.xml inválido.');

  // Estilos automáticos: negrito, itálico, sublinhado.
  const styles = new Map<string, TextStyle>();
  const collectStyles = (d: Document) => {
    for (const st of [...d.getElementsByTagNameNS(NS.style, 'style')]) {
      const name = st.getAttributeNS(NS.style, 'name');
      const tp = st.getElementsByTagNameNS(NS.style, 'text-properties')[0];
      if (!name || !tp) continue;
      styles.set(name, {
        bold: tp.getAttributeNS(NS.fo, 'font-weight') === 'bold',
        italic: tp.getAttributeNS(NS.fo, 'font-style') === 'italic',
        underline: !!tp.getAttributeNS(NS.style, 'text-underline-style') && tp.getAttributeNS(NS.style, 'text-underline-style') !== 'none',
      });
    }
  };
  collectStyles(doc);
  const stylesXml = files.get('styles.xml');
  if (stylesXml) collectStyles(new DOMParser().parseFromString(dec.decode(stylesXml), 'application/xml'));

  let title: string | undefined;
  const metaXml = files.get('meta.xml');
  if (metaXml) {
    const meta = new DOMParser().parseFromString(dec.decode(metaXml), 'application/xml');
    title = [...meta.getElementsByTagName('*')].find((e) => e.localName === 'title')?.textContent?.trim() || undefined;
  }

  const wrap = (html: string, styleName: string | null) => {
    const st = styleName ? styles.get(styleName) : undefined;
    if (!st) return html;
    let out = html;
    if (st.bold) out = `<strong>${out}</strong>`;
    if (st.italic) out = `<em>${out}</em>`;
    if (st.underline) out = `<u>${out}</u>`;
    return out;
  };

  const notes: string[] = [];

  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? '');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    const kids = () => [...el.childNodes].map(inline).join('');
    if (el.namespaceURI === NS.text) {
      switch (el.localName) {
        case 'span':
          return wrap(kids(), el.getAttributeNS(NS.text, 'style-name'));
        case 'a': {
          const href = el.getAttributeNS(NS.xlink, 'href') ?? '';
          return /^(https?:|mailto:)/i.test(href) ? `<a href="${escapeHtml(href)}">${kids()}</a>` : kids();
        }
        case 's':
          return ' '.repeat(Math.min(Number(el.getAttributeNS(NS.text, 'c') ?? 1) || 1, 100));
        case 'tab':
          return '&emsp;';
        case 'line-break':
          return '<br>';
        case 'note': {
          const citation = el.getElementsByTagNameNS(NS.text, 'note-citation')[0]?.textContent ?? String(notes.length + 1);
          const body = el.getElementsByTagNameNS(NS.text, 'note-body')[0];
          notes.push(`<li>${body ? [...body.childNodes].map(block).join('') : ''}</li>`);
          return `<sup>${escapeHtml(citation)}</sup>`;
        }
        case 'bookmark':
        case 'bookmark-start':
        case 'bookmark-end':
        case 'soft-page-break':
          return '';
        default:
          return kids();
      }
    }
    if (el.localName === 'frame') {
      const img = [...el.getElementsByTagName('*')].find((c) => c.localName === 'image');
      const href = img?.getAttributeNS(NS.xlink, 'href');
      const bytes = href ? files.get(href) : undefined;
      const mime = href ? imageMimeFromName(href) : undefined;
      if (bytes && mime && mime !== 'image/gif') return `<img src="data:${mime};base64,${base64(bytes)}" alt="">`;
      return '';
    }
    return kids();
  };

  const block = (node: Node): string => {
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    if (el.namespaceURI === NS.text) {
      switch (el.localName) {
        case 'h': {
          const level = Math.min(Math.max(Number(el.getAttributeNS(NS.text, 'outline-level') ?? 1) || 1, 1), 6);
          return `<h${level}>${inline(el)}</h${level}>`;
        }
        case 'p': {
          const inner = [...el.childNodes].map(inline).join('');
          return inner.trim() ? `<p>${wrap(inner, el.getAttributeNS(NS.text, 'style-name'))}</p>` : '';
        }
        case 'list':
          return `<ul>${[...el.children].map(block).join('')}</ul>`;
        case 'list-item':
        case 'list-header':
          return `<li>${[...el.children].map(block).join('')}</li>`;
        case 'section':
        case 'index-body':
          return [...el.children].map(block).join('');
        case 'table-of-content':
        case 'alphabetical-index':
          return [...el.getElementsByTagNameNS(NS.text, 'index-body')].map(block).join('');
        default:
          return '';
      }
    }
    if (el.namespaceURI === NS.table && el.localName === 'table') {
      const rows = [...el.getElementsByTagNameNS(NS.table, 'table-row')]
        .map((r) => {
          const cells = [...r.children]
            .filter((c) => c.localName === 'table-cell')
            .map((c) => {
              const span = Number(c.getAttributeNS(NS.table, 'number-columns-spanned') ?? 1);
              return `<td${span > 1 ? ` colspan="${span}"` : ''}>${[...c.children].map(block).join('')}</td>`;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      return `<table><tbody>${rows}</tbody></table>`;
    }
    return '';
  };

  const officeText = doc.getElementsByTagNameNS(NS.office, 'text')[0];
  if (!officeText) throw new Error('ODT sem corpo de texto.');
  let html = [...officeText.children].map(block).join('\n');
  if (notes.length) html += `<hr><section><h4>Notas</h4><ol>${notes.join('')}</ol></section>`;
  return { html, title };
}

export async function odtToFlow(data: Uint8Array | Blob, fallbackTitle?: string): Promise<FlowDocument> {
  const { html, title } = await odtToHtml(data);
  return htmlToFlow(html, title ?? fallbackTitle);
}
