import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const port = Number(process.env.PORT);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: port || 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: port || 4173,
  },
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
  },
});
