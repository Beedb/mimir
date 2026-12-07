/**
 * Leitor de EPUB (2 e 3) sem executar nada do livro: o XHTML de cada
 * capítulo é extraído, as imagens viram URLs locais (blob:), os links internos
 * são reescritos e todo o HTML passa pela sanitização. CSS e scripts do livro
 * são descartados — o texto usa o tema e a tipografia do leitor.
 */
import { sanitizeDocumentHtml } from '@/core/validation/sanitize';
import { extractZip } from '../zip';
import { imageMimeFromName } from '../formats';
import { normalizeTocLevels, resolveZipPath, withHeadingAnchors, type FlowDocument, type TocItem } from './flow';

export class EpubError extends Error {}

function parseXml(text: string, type: DOMParserSupportedType = 'application/xml'): Document {
  const doc = new DOMParser().parseFromString(text, type);
  if (doc.getElementsByTagName('parsererror').length) {
    if (type !== 'text/html') return new DOMParser().parseFromString(text, 'text/html');
    throw new EpubError('XML inválido no EPUB.');
  }
  return doc;
}

/** getElementsByTagName ignorando prefixo de namespace (dc:title, opf:item…). */
function byLocalName(root: Document | Element, name: string): Element[] {
  return [...root.getElementsByTagName('*')].filter((el) => el.localName === name);
}

const SVG_MIME = 'image/svg+xml';

export async function parseEpub(data: Uint8Array | Blob, fallbackTitle?: string): Promise<FlowDocument> {
  const entries = await extractZip(data);
  const files = new Map(entries.map((e) => [e.path, e.data]));
  const decoder = new TextDecoder();
  const readText = (p: string) => {
    const bytes = files.get(p);
    if (!bytes) throw new EpubError(`Arquivo ausente no EPUB: ${p}`);
    return decoder.decode(bytes);
  };

  const container = parseXml(readText('META-INF/container.xml'));
  const opfPath = byLocalName(container, 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new EpubError('EPUB sem arquivo OPF.');
  const opf = parseXml(readText(opfPath));

  const title = byLocalName(opf, 'title')[0]?.textContent?.trim() || fallbackTitle;
  const author = byLocalName(opf, 'creator')[0]?.textContent?.trim() || undefined;

  const manifest = new Map<string, { href: string; type: string; props: string }>();
  for (const item of byLocalName(opf, 'item')) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) manifest.set(id, { href: resolveZipPath(opfPath, href), type: item.getAttribute('media-type') ?? '', props: item.getAttribute('properties') ?? '' });
  }
  const spineEl = byLocalName(opf, 'spine')[0];
  const spine = byLocalName(opf, 'itemref')
    .filter((r) => r.getAttribute('linear') !== 'no')
    .map((r) => manifest.get(r.getAttribute('idref') ?? ''))
    .filter((m): m is { href: string; type: string; props: string } => !!m && files.has(m.href));
  if (!spine.length) throw new EpubError('EPUB sem capítulos legíveis.');

  // Recursos de imagem → blob URLs (criadas sob demanda e liberadas no dispose).
  const urls = new Map<string, string>();
  const resourceUrl = (path: string): string | null => {
    if (urls.has(path)) return urls.get(path)!;
    const bytes = files.get(path);
    if (!bytes) return null;
    const mime = path.toLowerCase().endsWith('.svg') ? SVG_MIME : imageMimeFromName(path);
    if (!mime) return null;
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    urls.set(path, url);
    return url;
  };

  const chapterIndex = new Map(spine.map((s, i) => [s.href, i]));
  const chapters: FlowDocument['chapters'] = [];
  const headingToc: TocItem[] = [];

  spine.forEach((item, idx) => {
    const raw = readText(item.href);
    const doc = parseXml(raw, item.type.includes('html') && !item.type.includes('xhtml') ? 'text/html' : 'application/xhtml+xml');
    const body = doc.getElementsByTagName('body')[0] ?? doc.documentElement;

    for (const img of [...body.getElementsByTagName('img')]) {
      const src = img.getAttribute('src');
      const url = src ? resourceUrl(resolveZipPath(item.href, src)) : null;
      if (url) img.setAttribute('src', url);
      else img.removeAttribute('src');
    }
    // <svg><image xlink:href> (capas): converte em <img>.
    for (const svg of [...body.getElementsByTagName('svg')]) {
      const image = svg.getElementsByTagName('image')[0];
      const href = image?.getAttribute('xlink:href') ?? image?.getAttribute('href');
      const url = href ? resourceUrl(resolveZipPath(item.href, href)) : null;
      const replacement = doc.createElement('img');
      if (url) replacement.setAttribute('src', url);
      replacement.setAttribute('alt', '');
      svg.replaceWith(replacement);
    }
    for (const a of [...body.getElementsByTagName('a')]) {
      const href = a.getAttribute('href') ?? '';
      if (/^(https?:|mailto:)/i.test(href)) continue;
      a.removeAttribute('href');
      if (!href) continue;
      const [file, anchor] = href.split('#');
      const target = file ? chapterIndex.get(resolveZipPath(item.href, file)) : idx;
      // Link interno vira "#mimir-ch:<capítulo>:<âncora>", tratado pelo leitor.
      if (target !== undefined) a.setAttribute('href', `#mimir-ch:${target}:${anchor ?? ''}`);
    }

    const html = sanitizeDocumentHtml(body.innerHTML);
    const withAnchors = withHeadingAnchors(html, idx);
    const firstHeading = withAnchors.toc[0]?.label;
    chapters.push({ title: firstHeading ?? `Capítulo ${idx + 1}`, html: withAnchors.html });
    headingToc.push(...withAnchors.toc);
  });

  // Sumário oficial do livro: nav (EPUB 3) ou NCX (EPUB 2).
  let toc: TocItem[] = [];
  const navItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'));
  const tocTarget = (base: string, href: string | null): Pick<TocItem, 'chapter' | 'anchor'> | null => {
    if (!href) return null;
    const [file, anchor] = href.split('#');
    const chapter = chapterIndex.get(resolveZipPath(base, file ?? ''));
    if (chapter === undefined) return null;
    return { chapter, anchor: anchor ? `user-content-${anchor}` : undefined };
  };
  if (navItem && files.has(navItem.href)) {
    const nav = parseXml(readText(navItem.href), 'application/xhtml+xml');
    const tocNav = byLocalName(nav, 'nav').find((n) => (n.getAttribute('epub:type') ?? n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? '').includes('toc')) ?? byLocalName(nav, 'nav')[0];
    const walk = (ol: Element, level: number) => {
      for (const li of [...ol.children].filter((c) => c.localName === 'li')) {
        const a = [...li.children].find((c) => c.localName === 'a' || c.localName === 'span');
        const target = a ? tocTarget(navItem.href, a.getAttribute('href')) : null;
        const label = a?.textContent?.replace(/\s+/g, ' ').trim();
        if (label && target) toc.push({ label, level, ...target });
        const sub = [...li.children].find((c) => c.localName === 'ol');
        if (sub) walk(sub, level + 1);
      }
    };
    const ol = tocNav ? byLocalName(tocNav, 'ol')[0] : undefined;
    if (ol) walk(ol, 1);
  }
  if (!toc.length) {
    const ncxId = spineEl?.getAttribute('toc');
    const ncx = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml');
    if (ncx && files.has(ncx.href)) {
      const doc = parseXml(readText(ncx.href));
      const walk = (parent: Element, level: number) => {
        for (const np of [...parent.children].filter((c) => c.localName === 'navPoint')) {
          const label = byLocalName(np, 'text')[0]?.textContent?.replace(/\s+/g, ' ').trim();
          const target = tocTarget(ncx.href, byLocalName(np, 'content')[0]?.getAttribute('src') ?? null);
          if (label && target) toc.push({ label, level, ...target });
          walk(np, level + 1);
        }
      };
      const navMap = byLocalName(doc, 'navMap')[0];
      if (navMap) walk(navMap, 1);
    }
  }
  if (!toc.length) toc = normalizeTocLevels(headingToc);

  // Títulos dos capítulos a partir do sumário, quando houver.
  for (const t of toc) {
    const ch = chapters[t.chapter];
    if (ch && ch.title.startsWith('Capítulo ') && !t.anchor) ch.title = t.label;
  }

  return {
    title,
    author,
    chapters,
    toc,
    mode: 'prose',
    dispose: () => urls.forEach((u) => URL.revokeObjectURL(u)),
  };
}
