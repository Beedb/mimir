/**
 * Gera os ícones PNG do PWA a partir de public/icons/mimir.svg usando o Chromium do Playwright.
 * Uso: node scripts/generate-icons.mjs
 */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const svg = readFileSync(resolve('public/icons/mimir.svg'), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [192, 512]) {
  const pad = Math.round(size * 0.1);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:#0d0b0c;display:grid;place-items:center;width:${size}px;height:${size}px">` +
      `<div style="width:${size - pad * 2}px;height:${size - pad * 2}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  await page.screenshot({ path: resolve(`public/icons/icon-${size}.png`), omitBackground: false });
}
await browser.close();
console.log('Ícones gerados.');
