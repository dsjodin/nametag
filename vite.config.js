import { defineConfig } from 'vite';
import { cpSync } from 'node:fs';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The whole app, fonts included, is built into one self-contained index.html,
// so nothing has to be fetched as a separate file when it runs.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 6000 },
  plugins: [
    viteSingleFile(),
    {
      // The font licences travel with the build.
      name: 'font-licenses',
      closeBundle() { cpSync('src/assets/fonts/licenses', 'dist/fonts/licenses', { recursive: true }); },
    },
  ],
});
