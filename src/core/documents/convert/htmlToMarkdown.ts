/**
 * Conversão simples de HTML sanitizado para Markdown (exportação de
 * DOCX/ODT/EPUB). Cobre títulos, parágrafos, ênfase, links, listas,
 * citações, código, imagens (texto alternativo) e tabelas.
 */
function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ').replace(/([*_`\\[\]])/g, '\\$1');
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  const kids = [...el.childNodes].map(inline).join('');
  switch (el.tagName.toLowerCase()) {
    case 'strong':
    case 'b':
      return kids.trim() ? `**${kids.trim()}**` : '';
    case 'em':
    case 'i':
      return kids.trim() ? `*${kids.trim()}*` : '';
    case 'code':
      return `\`${el.textContent ?? ''}\``;
    case 'a': {
      const href = el.getAttribute('href');
      return href ? `[${kids}](${href})` : kids;
    }
    case 'br':
      return '  \n';
    case 'img':
      return el.getAttribute('alt') ? `[imagem: ${el.getAttribute('alt')}]` : '';
    case 'sup':
      return `^${kids}`;
    default:
      return kids;
  }
}

function block(node: Node, depth = 0): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const t = inline(node).trim();
    return t ? `${t}\n\n` : '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  const children = () => [...el.childNodes].map((c) => block(c, depth)).join('');
  if (/^h[1-6]$/.test(tag)) return `${'#'.repeat(Number(tag[1]))} ${inline(el).trim()}\n\n`;
  switch (tag) {
    case 'p':
    case 'figcaption': {
      const t = [...el.childNodes].map(inline).join('').trim();
      return t ? `${t}\n\n` : '';
    }
    case 'blockquote':
      return (
        children()
          .trim()
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n') + '\n\n'
      );
    case 'pre':
      return `\`\`\`\n${el.textContent ?? ''}\n\`\`\`\n\n`;
    case 'hr':
      return '---\n\n';
    case 'ul':
    case 'ol': {
      const items = [...el.children].filter((c) => c.tagName.toLowerCase() === 'li');
      return (
        items
          .map((li, i) => {
            const marker = tag === 'ol' ? `${i + 1}.` : '-';
            const nested = [...li.children].filter((c) => /^(ul|ol)$/i.test(c.tagName));
            const text = [...li.childNodes]
              .filter((c) => !(c.nodeType === Node.ELEMENT_NODE && /^(ul|ol)$/i.test((c as Element).tagName)))
              .map((c) => (c.nodeType === Node.ELEMENT_NODE && (c as Element).tagName.toLowerCase() === 'p' ? inline(c) : inline(c)))
              .join('')
              .trim();
            const sub = nested.map((n) => block(n, depth + 1)).join('');
            return `${'  '.repeat(depth)}${marker} ${text}\n${sub}`;
          })
          .join('') + (depth === 0 ? '\n' : '')
      );
    }
    case 'table': {
      const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => inline(td).trim().replace(/\|/g, '\\|')));
      if (!rows.length) return '';
      const width = Math.max(...rows.map((r) => r.length));
      const pad = (r: string[]) => [...r, ...Array(width - r.length).fill('')];
      const [head, ...body] = rows;
      return `| ${pad(head!).join(' | ')} |\n| ${Array(width).fill('---').join(' | ')} |\n${body.map((r) => `| ${pad(r).join(' | ')} |`).join('\n')}\n\n`;
    }
    case 'img':
      return inline(el) ? `${inline(el)}\n\n` : '';
    default:
      return children();
  }
}

export function htmlToMarkdown(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  return [...tpl.content.childNodes]
    .map((n) => block(n))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
