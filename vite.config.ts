import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file: it opens from any host, or straight from disk.
export default defineConfig({
  root: 'web',
  plugins: [viteSingleFile()],
  worker: { format: 'es' },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 3000 },
});
