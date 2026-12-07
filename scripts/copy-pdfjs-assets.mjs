/**
 * Copia os recursos do PDF.js (CMaps, fontes padrão, decodificadores WASM e
 * perfis ICC) para public/pdfjs, para que o leitor funcione 100% offline.
 * O sandbox de scripts (QuickJS) não é copiado: o Mímir nunca executa
 * JavaScript contido em PDFs.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');

if (!existsSync(src)) {
  console.error('pdfjs-dist não encontrado. Rode npm install.');
  process.exit(1);
}
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'iccs']) cpSync(join(src, dir), join(dest, dir), { recursive: true });
mkdirSync(join(dest, 'wasm'), { recursive: true });
for (const f of readdirSync(join(src, 'wasm'))) {
  if (/quickjs/i.test(f)) continue;
  cpSync(join(src, 'wasm', f), join(dest, 'wasm', f));
}
console.log('Recursos do PDF.js copiados para public/pdfjs');
