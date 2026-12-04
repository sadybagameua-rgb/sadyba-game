import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { styleTokenViolations } from './check-style-tokens.mjs';

test('rejects literal colors and layout lengths outside the theme', () => {
  for (const value of ['#fff', 'rgba(1, 2, 3, .5)', 'hsl(10 20% 30%)', 'rebeccapurple', 'transparent']) {
    assert.notEqual(styleTokenViolations(`color: ${value};`).length, 0, value);
  }
  for (const property of ['padding', 'margin-inline', 'gap', 'border-top-left-radius', 'box-shadow', 'text-shadow']) {
    assert.notEqual(styleTokenViolations(`${property}: 2px;`).length, 0, property);
  }
  assert.notEqual(styleTokenViolations('color: var(--color-bg, red);').length, 0);
  assert.notEqual(styleTokenViolations('padding: var(--space-s, 2px);').length, 0);
});

test('allows tokens and direct important/inherit declarations but not token values', () => {
  assert.deepEqual(styleTokenViolations('padding: calc(var(--space-s) + var(--space-m)); color: var(--color-bg); border-radius: inherit; letter-spacing: 0 !important;'), []);
  assert.equal(styleTokenViolations('--bad: inherit;', true).length, 1);
  assert.equal(styleTokenViolations('--bad: 0 !important;', true).length, 1);
  assert.deepEqual(styleTokenViolations('--color-bg: rgba(0,0,0,.5);', true), []);
  assert.notEqual(styleTokenViolations('--color-aabbcc: white;', true).length, 0);
});
