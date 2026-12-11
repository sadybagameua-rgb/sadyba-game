import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

describe('назви техніки', () => {
  it('не використовує реальні бренди в коді та даних', () => {
    // VISION §16: лише вигадані бренди.
    const latin = ['john deere', 'claas', 'new holland', 'case ih', 'fendt', 'massey ferguson', 'kubota', 'deutz', 'valtra', 'krone', 'kuhn', 'amazone', 'lemken', 'horsch', 'väderstad', 'pöttinger', 'challenger', 'versatile', 'zetor', 'jcb', 'caterpillar', 'mtz', 'belarus'];
    const cyrillic = ['джон дір', 'клаас', 'нью холланд', 'фендт', 'массей', 'кубота', 'мтз', 'беларус', 'хтз', 'юмз'];
    const targets = files('src').filter((path) => (path.endsWith('.ts') && !path.endsWith('.test.ts'))
      || (path.startsWith('src/data/') && path.endsWith('.json')));
    const violations: string[] = [];
    for (const path of targets) {
      const content = readFileSync(path, 'utf8');
      for (const name of latin) if (new RegExp(`\\b${name}\\b`, 'iu').test(content)) violations.push(`${path}: ${name}`);
      for (const name of cyrillic) if (new RegExp(`(?<![а-яіїєґ])${name}(?![а-яіїєґ])`, 'iu').test(content)) violations.push(`${path}: ${name}`);
    }
    expect(violations).toEqual([]);
  });
});
