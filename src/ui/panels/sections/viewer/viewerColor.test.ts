import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readViewerThemeToken } from './themeColor.testSupport';

describe('кольори переглядача техніки', () => {
  it('визначає в темі всі кольори, які читає переглядач', () => {
    const source = readFileSync(new URL('./MachineViewer.ts', import.meta.url), 'utf8');
    const direct = [...source.matchAll(/viewerColor\('(machine-color-[a-z-]+)'\)/g)]
      .map((match) => match[1]!);
    const roles = source.match(/const roles:\s*MachinePartRole\[\]\s*=\s*\[([^\]]+)\]/)?.[1];
    expect(direct.length).toBeGreaterThan(0);
    expect(roles).toBeDefined();
    const roleTokens = [...roles!.matchAll(/'([a-z-]+)'/g)].map((match) => `machine-color-${match[1]}`);
    expect(roleTokens.length).toBeGreaterThan(0);
    for (const token of [...direct, ...roleTokens]) {
      expect(readViewerThemeToken(`--${token}`), token).toMatch(/^#[\da-fA-F]{6}$/);
    }
  });
});
