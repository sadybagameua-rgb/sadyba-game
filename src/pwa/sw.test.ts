import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

describe('стратегія сервісного працівника', () => {
  it('кешує лише ресурси у власній області', () => {
    const source = readFileSync('public/sw.js', 'utf8');
    const context = { URL, self: { addEventListener() {} } };
    const strategy = runInNewContext(`${source}\nstrategyFor`, context) as
      (url: string, method: string, mode: string, scope: string) => string;
    const scope = 'https://example.org/sadyba-game/';
    expect(strategy(scope, 'GET', 'navigate', scope)).toBe('network-first');
    expect(strategy(`${scope}assets/index-abc.js`, 'GET', 'cors', scope)).toBe('cache-first');
    expect(strategy(`${scope}manifest.webmanifest`, 'GET', 'cors', scope)).toBe('stale-while-revalidate');
    expect(strategy(`${scope}sw.js`, 'GET', 'cors', scope)).toBe('bypass');
    expect(strategy(`${scope}favicon.svg`, 'POST', 'cors', scope)).toBe('bypass');
    expect(strategy('https://example.org/outside/favicon.svg', 'GET', 'cors', scope)).toBe('bypass');
    expect(strategy('https://other.example/favicon.svg', 'GET', 'cors', scope)).toBe('bypass');
  });
});
