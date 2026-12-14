import { defineConfig } from 'vite';
import { cpSync } from 'node:fs';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
  plugins: [{
    // The font licences travel with the build.
    name: 'font-licenses',
    closeBundle() { cpSync('src/assets/fonts/licenses', 'dist/fonts/licenses', { recursive: true }); },
  }],
});
