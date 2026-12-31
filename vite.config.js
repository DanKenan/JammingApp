import { releaseDefaults } from './src/services/releaseDefaults.js';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Keep the editable snapshot complete. In production each release needs only
// one copy of its shared metadata. catalog.js restores inherited values at load.
const compactCatalog = {
  name: 'compact-catalog',
  apply: 'build',
  enforce: 'pre',
  load(id) {
    if (!id.endsWith('/data/catalogSnapshot.json?url')) return;
    const snapshot = JSON.parse(readFileSync(id.split('?')[0], 'utf8'));
    for (const artist of snapshot.artists) {
      for (const release of [...artist.albums, ...artist.singles]) {
        const defaults = Object.entries(releaseDefaults(release));
        for (const track of release.tracks) {
          for (const [field, value] of defaults) {
            if (JSON.stringify(track[field]) === JSON.stringify(value))
              delete track[field];
          }
        }
      }
    }
    const ref = this.emitFile({
      type: 'asset',
      name: 'catalogSnapshot.json',
      source: JSON.stringify(snapshot),
    });
    return 'export default import.meta.ROLLUP_FILE_URL_' + ref;
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), compactCatalog],
  server: { port: 3000 },
  build: { target: 'esnext', outDir: 'dist', sourcemap: false },
});
