import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// In dev, /api is proxied to the Express backend so the browser never talks to OBP directly.
// BACKEND_PORT comes from the repo-root .env (shared with the backend), default 4000.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, '..', ''), ...process.env };
  return {
    plugins: [react()],
    envDir: '..',
    envPrefix: 'VITE_', // only VITE_* vars are exposed to browser code; OBP secrets never are
    server: {
      port: 5173,
      proxy: {
        '/api': `http://localhost:${env.BACKEND_PORT || 4000}`,
        '/.well-known': `http://localhost:${env.BACKEND_PORT || 4000}`,
      },
    },
  };
});
