import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const rootDirectory = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, rootDirectory, '');

  return {
    base: './',
    plugins: [react()],
    envDir: rootDirectory,
    server: {
      port: 5173,
      strictPort: true,
      allowedHosts: env.DEV_ALLOWED_HOST ? [env.DEV_ALLOWED_HOST] : [],
      proxy: { '/api': 'http://127.0.0.1:' + (env.API_PORT || '3001') },
    },
    preview: { port: 4173, strictPort: true },
    build: { target: 'es2022' },
  };
});
