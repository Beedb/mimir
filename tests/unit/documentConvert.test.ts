import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { htmlToText, jsonToFlow, markdownToFlow, resolveZipPath, textToFlow } from '@/core/documents/convert/flow';
import { parseEpub } from '@/core/documents/convert/epub';
import { odtToHtml } from '@/core/documents/convert/odt';
import { htmlToMarkdown } from '@/core/documents/convert/htmlToMarkdown';
import { findTextRanges } from '@/shared/utilities/textRanges';

describe('conversores de texto', () => {
  it('markdown gera sumário e remove scripts', () => {
    const flow = markdownToFlow('# Um\n\ntexto <script>alert(1)</script>\n\n## Dois\n\n<img src=x onerror=alert(1)>');
    expect(flow.toc.map((t) => [t.label, t.level])).toEqual([
      ['Um', 1],
      ['Dois', 2],
    ]);
    expect(flow.chapters[0]!.html).not.toMatch(/script|onerror/);
  });

  it('texto e JSON são escapados', () => {
    expect(textToFlow('<b>oi</b>').chapters[0]!.html).toContain('&lt;b&gt;');
    expect(jsonToFlow('{"a":1}').chapters[0]!.html).toContain('&quot;a&quot;: 1');
  });

  it('resolve caminhos relativos em pacotes', () => {
    expect(resolveZipPath('OEBPS/text/c1.xhtml', '../images/a%20b.png')).toBe('OEBPS/images/a b.png');
    expect(resolveZipPath('OEBPS/c1.xhtml', 'c2.xhtml#x')).toBe('OEBPS/c2.xhtml');
  });

  it('html → markdown', () => {
    const md = htmlToMarkdown('<h2>Título</h2><p>Um <strong>forte</strong> e <a href="https://x.y">link</a>.</p><ul><li>a</li><li>b</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>');
    expect(md).toContain('## Título');
    expect(md).toContain('**forte**');
    expect(md).toContain('[link](https://x.y)');
    expect(md).toContain('- a\n- b');
    expect(md).toContain('| A | B |');
  });

  it('extrai texto de HTML com quebras', () => {
    expect(htmlToText('<p>a</p><p>b</p>')).toBe('a\nb');
  });
});

describe('EPUB', () => {
  const epub = () =>
    zipSync({
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8('<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Livro Teste</dc:title><dc:creator>Autora</dc:creator></metadata>
        <manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/><item id="img" href="img/a.png" media-type="image/png"/></manifest>
        <spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`),
      'OEBPS/nav.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="c1.xhtml">Começo</a></li><li><a href="c2.xhtml#fim">Fim</a></li></ol></nav></body></html>'),
      'OEBPS/c1.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Começo</h1><p>Texto <a href="c2.xhtml#fim">ir</a> <a href="javascript:alert(1)">mal</a></p><img src="img/a.png"/><script>alert(1)</script></body></html>'),
      'OEBPS/c2.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml"><body><p id="fim" onclick="x()">Fim do livro</p></body></html>'),
      'OEBPS/img/a.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    });

  it('lê metadados, capítulos, sumário e reescreve links', async () => {
    const flow = await parseEpub(epub());
    expect(flow.title).toBe('Livro Teste');
    expect(flow.author).toBe('Autora');
    expect(flow.chapters).toHaveLength(2);
    expect(flow.toc.map((t) => [t.label, t.chapter, t.anchor])).toEqual([
      ['Começo', 0, undefined],
      ['Fim', 1, 'user-content-fim'],
    ]);
    const c1 = flow.chapters[0]!.html;
    expect(c1).toContain('href="#mimir-ch:1:fim"');
    expect(c1).not.toMatch(/javascript|<script/);
    expect(c1).toMatch(/src="blob:/);
    expect(flow.chapters[1]!.html).not.toContain('onclick');
    flow.dispose?.();
  });
});

describe('ODT', () => {
  it('converte títulos, parágrafos com estilo, listas e tabelas', async () => {
    const content = `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">
      <office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles>
      <office:body><office:text><text:h text:outline-level="2">Capítulo</text:h><text:p>Um <text:span text:style-name="T1">negrito</text:span>&lt;script&gt;</text:p>
      <text:list><text:list-item><text:p>item</text:p></text:list-item></text:list>
      <table:table><table:table-row><table:table-cell><text:p>c1</text:p></table:table-cell></table:table-row></table:table></office:text></office:body></office:document-content>`;
    const odt = zipSync({ mimetype: strToU8('application/vnd.oasis.opendocument.text'), 'content.xml': strToU8(content) });
    const { html } = await odtToHtml(odt);
    expect(html).toContain('<h2>Capítulo</h2>');
    expect(html).toContain('<strong>negrito</strong>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<li><p>item</p></li>');
    expect(html).toContain('<td><p>c1</p></td>');
  });
});

describe('busca no DOM', () => {
  it('encontra texto dividido em vários nós, sem acentos e sem caixa', () => {
    const div = document.createElement('div');
    div.innerHTML = '<span>Bola de </span><span>Fogo</span> causa <b>dano</b>. bola   de fogo!';
    const ranges = findTextRanges(div, 'BOLA DE FOGO');
    expect(ranges).toHaveLength(2);
    expect(ranges[0]!.toString()).toBe('Bola de Fogo');
    expect(findTextRanges(div, 'dano')).toHaveLength(1);
    const acc = document.createElement('p');
    acc.textContent = 'Ação e reação';
    expect(findTextRanges(acc, 'acao').map((r) => r.toString())).toEqual(['Ação', 'ação']);
  });
});
