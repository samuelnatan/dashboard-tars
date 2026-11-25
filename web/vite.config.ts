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
      '/api': { target: 'http://127.0.0.1:4411' },
    },
  },
  preview: { host: '127.0.0.1', port: 4173 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/teste/setup.ts'],
    css: false,
    restoreMocks: true,
  },
});
