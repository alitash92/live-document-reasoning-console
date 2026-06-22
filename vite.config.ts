import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'apps/web',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4820',
        // The trace endpoint is server-sent events — disable buffering so
        // phase events reach the browser the instant the server emits them.
        changeOrigin: true,
      },
    },
  },
});
