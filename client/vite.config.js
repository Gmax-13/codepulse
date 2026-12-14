import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The dashboard chunk is mostly Recharts and is lazy-loaded with its route.
  build: { chunkSizeWarningLimit: 600 },
  server: {
    port: 5173,
    // Same-origin API calls in development: the session cookie just works, no CORS preflights.
    proxy: {
      '/api': { target: process.env.API_PROXY_TARGET || 'http://localhost:5000', changeOrigin: false },
    },
  },
});
