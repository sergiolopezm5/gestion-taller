/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { VitePWA } from 'vite-plugin-pwa'

// Zona fija: los tests de fechas locales deben dar lo mismo en cualquier máquina o CI.
process.env.TZ = 'Europe/Madrid'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Solo el service worker (D-255): el manifiesto es dinámico por taller (lo sirve el backend).
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      manifest: false,
      injectRegister: false,
      registerType: 'prompt',
      injectManifest: {
        // Solo estáticos con hash y la página sin conexión. Nunca index.html.
        globPatterns: ['assets/**/*.{js,css,woff2,png,svg}', 'offline.html'],
        // El bundle principal pasa de los 2 MiB por defecto.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        rollupFormat: 'iife',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Para probar la PWA en local: `VITE_API_BASE_URL=/api` y el origen único de Vite (README).
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    // Inocuo en `node`; los tests de componentes llevan `// @vitest-environment jsdom`.
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
  },
})
