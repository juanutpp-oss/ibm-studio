import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// BASE_PATH: subpasta onde o app é publicado (ex.: /ibm-studio/ no GitHub Pages).
const base = process.env.BASE_PATH || '/';

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'demo'
      ? [viteSingleFile()]
      : [VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['icon.svg'],
          manifest: {
            name: 'IBM Studio — Escala',
            short_name: 'IBM Escala',
            description: 'Escalas, eventos e repertório do Ministério de Louvor e Mídia da IBM Nova Friburgo',
            lang: 'pt-BR',
            theme_color: '#0b0e14',
            background_color: '#0b0e14',
            display: 'standalone',
            start_url: base,
            scope: base,
            icons: [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
        })]),
  ],
  worker: { format: 'es' },
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', target: 'es2022' },
}));
