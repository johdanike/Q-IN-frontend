/// <reference types="vitest" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
const backend = process.env.VITE_API_URL || 'http://localhost:1989'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // sockjs-client expects Node's `global`.
  define: { global: 'globalThis' },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
      },
      '/ws': {
        target: backend,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    port: 4173,
    host: '0.0.0.0',
  },
  test: {
    environment: 'node',
    // Keep tests deterministic and offline: no production API URL or browser storage.
    env: { VITE_API_URL: 'https://api.test.invalid' },
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          store: ['zustand'],
          qrcode: ['qrcode'],
          websocket: ['@stomp/stompjs', 'sockjs-client'],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
})
