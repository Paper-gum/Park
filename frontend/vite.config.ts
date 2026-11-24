import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'olpark-precache',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle)
          .filter(file => file.endsWith('.js') || file.endsWith('.css'))
          .sort()
          .map(file => `/${file}`);
        const version = createHash('sha256')
          .update(JSON.stringify(assets))
          .update(readFileSync(new URL('./index.html', import.meta.url)))
          .digest('hex')
          .slice(0, 12);

        this.emitFile({
          type: 'asset',
          fileName: 'pwa-assets.js',
          source: `self.olparkBuild = ${JSON.stringify({ version, assets })};\n`,
        });
      },
    },
  ],
  server: { strictPort: true },
  css: { postcss: { plugins: [] } },
});
