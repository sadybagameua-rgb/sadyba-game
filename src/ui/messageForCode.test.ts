import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { messageForCode, refusalMessages } from './messageForCode';

const engineSources = [
  new URL('../core/engine.ts', import.meta.url),
  new URL('../core/engineV40.ts', import.meta.url),
  new URL('../core/engineV41.ts', import.meta.url),
];

it('нові відмови й усі зареєстровані повідомлення не показують службових кодів', () => {
  for (const code of Object.keys(refusalMessages)) {
    expect(messageForCode(code)).not.toMatch(/\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/);
    expect(messageForCode(code)).not.toContain(code);
  }
});
const operationSource = new URL('../core/operations.ts', import.meta.url);

function sourceCodes(source: string, expression: RegExp): string[] {
  return [...source.matchAll(expression)].map((match) => match[1]!).filter(Boolean);
}

it('має українське повідомлення для кожного коду відмови рушія й котирувань', () => {
  const codes = new Set<string>();
  const rejectPattern = /reject(?:V40)?\([^\n]*?,\s*'([A-Z][A-Z0-9_]+)'/g;
  for (const url of engineSources) {
    for (const code of sourceCodes(readFileSync(url, 'utf8'), rejectPattern)) codes.add(code);
  }
  const operationText = readFileSync(operationSource, 'utf8');
  const operationPattern = /(?:code|reason)\s*=\s*'([A-Z][A-Z0-9_]+)'/g;
  for (const code of sourceCodes(operationText, operationPattern)) codes.add(code);
  for (const code of [
    'MACHINE_BUSY', 'NO_IMPLEMENT', 'NO_TRACTOR', 'NO_TRACTOR_POWER',
    'OPERATION_BLOCKED', 'RENT_REFERENCE_MISSING',
  ]) codes.add(code);

  for (const code of codes) {
    expect(messageForCode(code), code).not.toBe(`Дію не виконано (${code}).`);
  }
});
