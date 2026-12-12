import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const sourceRoot = fileURLToPath(new URL('.', import.meta.url));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : entry.isFile() ? [path] : [];
  });
}

describe('lazy chunks', () => {
  it('keeps three inside the machine viewer and removes the old yard scene', () => {
    for (const path of sourceFiles(sourceRoot)) {
      const name = relative(sourceRoot, path).split(sep).join('/');
      if (name === 'lazyChunks.test.ts') continue;
      const source = readFileSync(path, 'utf8');
      if (!name.startsWith('ui/panels/sections/viewer/')) {
        expect(source, name).not.toMatch(/\bfrom\s+['"]three['"]/);
      }
      expect(source, name).not.toMatch(/#scene-layer|scene-canvas|SceneLayer|FarmScene/);
      if (name !== 'ui/router.ts' && name !== 'ui/router.test.ts' && name !== 'mapFarmE2e.test.ts') {
        expect(source, name).not.toContain('#/dvir');
      }
    }
  });
});
