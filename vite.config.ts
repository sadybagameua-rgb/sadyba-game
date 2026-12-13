import { defineConfig } from 'vitest/config';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export default defineConfig({
  base: '/sadyba-game/',
  plugins: [{
    name: 'version-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const source = readFileSync('public/sw.js', 'utf8');
      const hash = createHash('sha256').update(source);
      for (const [name, output] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        hash.update(name).update(output.type === 'chunk' ? output.code : output.source);
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__SW_VERSION__', hash.digest('hex').slice(0, 16)) });
    },
  }],
  build: {
    chunkSizeWarningLimit: 550,
  },
  test: {
    environment: 'node',
  },
});
