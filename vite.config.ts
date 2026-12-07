/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

/**
 * BASE_PATH define o subdiretório de publicação (ex.: "/mimir/" no GitHub Pages).
 * Padrão "./" — caminhos relativos funcionam em qualquer subdiretório, pois a
 * navegação usa HashRouter e não depende de rotas de servidor.
 */
const base = process.env.BASE_PATH ?? './';

/**
 * Política de segurança de conteúdo aplicada apenas no build (no modo dev o
 * Vite injeta scripts inline). Bloqueia scripts externos e de terceiros.
 */
const CSP = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' permite apenas compilar WebAssembly (decodificadores de imagem do PDF.js); não habilita eval de JS.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-src 'self' blob:",
].join('; ');

const cspPlugin: Plugin = {
  name: 'mimir-csp',
  apply: 'build',
  transformIndexHtml(html) {
    return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
  },
};

export default defineConfig({
  base,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    cspPlugin,
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.svg', 'icons/*.png'],
      manifest: {
        name: 'Mímir — Gerenciador de RPG',
        short_name: 'Mímir',
        description: 'Plataforma pessoal, local e offline para gerenciar sistemas, regras e personagens de RPG.',
        lang: 'pt-BR',
        theme_color: '#141113',
        background_color: '#0e0c0d',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/mimir.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff,woff2,webmanifest,wasm,bcmap,pfb,ttf,icc}'],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    // Bundle principal inclui React, roteador, Dexie e Zod; tudo é pré-cacheado para uso offline.
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
  },
});
