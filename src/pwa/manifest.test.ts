import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('маніфест та іконки застосунку', () => {
  it('оголошує ландшафтний застосунок і всі потрібні розміри', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
      name: string; lang: string; display: string; orientation: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[];
    };
    expect(manifest).toMatchObject({ name: 'Садиба', lang: 'uk', display: 'standalone', orientation: 'landscape' });
    expect(['./', './#/mapa']).toContain(manifest.start_url);
    const worker = readFileSync('public/sw.js', 'utf8');
    expect(worker).not.toMatch(/scene-layer|scene-poster|FarmScene/);
    expect(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true);
    for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-maskable-512.png', 512], ['apple-touch-icon.png', 180]] as const) {
      const png = readFileSync(`public/icons/${file}`);
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(png.readUInt32BE(16)).toBe(size);
      expect(png.readUInt32BE(20)).toBe(size);
    }
    for (const icon of manifest.icons) expect(readFileSync(`public/${icon.src}`).length).toBeGreaterThan(0);
  });
});
