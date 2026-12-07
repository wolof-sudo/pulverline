import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// SINGLEFILE=1 bündelt alles in eine index.html (für die Vorschau als Artifact).
export default defineConfig({
  base: './',
  plugins: process.env.SINGLEFILE ? [viteSingleFile()] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
