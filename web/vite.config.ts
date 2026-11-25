/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O servidor do painel (server/) escuta em 127.0.0.1:4411 e aceita escritas
// vindas de http://127.0.0.1:5173 em modo --dev. Por isso o Vite fica preso
// a esse host e porta, e encaminha /api (REST + SSE) para o servidor.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      // changeOrigin troca o Host para 127.0.0.1:4411, que o servidor exige.
      // O Origin do navegador (http://127.0.0.1:5173) segue intacto e é aceito
      // nas escritas quando o servidor roda com --dev (npm run dev na raiz).
      '/api': { target: 'http://127.0.0.1:4411', changeOrigin: true },
    },
  },
  // Em produção o próprio servidor serve web/dist em 127.0.0.1:4411 (mesma
  // origem, sem proxy). O preview só serve para conferir o build.
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: { '/api': { target: 'http://127.0.0.1:4411', changeOrigin: true } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/teste/setup.ts'],
    css: false,
    restoreMocks: true,
  },
});
