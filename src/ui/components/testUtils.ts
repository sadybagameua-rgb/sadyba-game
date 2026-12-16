import { expect } from 'vitest';

export function expectNoInlineColors(html: string): void {
  expect(html).not.toMatch(/style="[^"]*color/i);
  expect(html).not.toMatch(/#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b/i);
}
