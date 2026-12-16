import { expect, it } from 'vitest';
import { renderIconSlot } from './IconSlot';
import { expectNoInlineColors } from './testUtils';

it('показує порожній слот або погоджене зображення без службових підписів', () => {
  const empty = renderIconSlot({ id: 'date', size: 'hud' });
  expect(empty).toContain('aria-hidden="true"');
  expect(empty).not.toContain('<img');
  expectNoInlineColors(empty);
  const image = renderIconSlot({ id: 'date', size: 'hud', src: '/art/date.webp' });
  expect(image).toContain('<img src="/art/date.webp" alt="" loading="lazy" decoding="async">');
  expectNoInlineColors(image);
});
