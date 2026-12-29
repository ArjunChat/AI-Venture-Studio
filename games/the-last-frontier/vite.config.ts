import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: { chunkSizeWarningLimit: 4600, rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'rapier', test: /rapier3d/ }, { name: 'three', test: /node_modules[\/](three|@react-three|three-stdlib)/ }, { name: 'react', test: /node_modules[\/](react|react-dom|scheduler)[\/]/ }] } } } },
  server: { port: 5173 },
  preview: { port: 4173 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
});
