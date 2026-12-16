import { describe, expect, it } from 'vitest';
import { selectLayoutMode, shouldPromptRotate } from './layout';

describe('режим розкладки', () => {
  it.each([
    [852, 393, 'phone'],
    [780, 360, 'phone'],
    [667, 375, 'phone'],
    [1023, 768, 'phone'],
    [1024, 480, 'phone'],
    [393, 852, 'phone'],
    [400, 400, 'phone'],
    [1024, 768, 'desktop'],
    [1280, 800, 'desktop'],
    [1920, 1080, 'desktop'],
  ] as const)('визначає режим для %i×%i', (width, height, expected) => {
    expect(selectLayoutMode(width, height)).toBe(expected);
  });

  it('показує підказку повороту лише в портретній сенсорній розкладці', () => {
    expect(shouldPromptRotate({ width: 393, height: 852, pointerCoarse: true, hoverHover: false })).toBe(true);
    expect(shouldPromptRotate({ width: 393, height: 852, pointerCoarse: false, hoverHover: true })).toBe(false);
    expect(shouldPromptRotate({ width: 852, height: 393, pointerCoarse: true, hoverHover: false })).toBe(false);
    expect(shouldPromptRotate({ width: 800, height: 1280, pointerCoarse: false, hoverHover: true })).toBe(false);
    expect(shouldPromptRotate({ width: 800, height: 1280, pointerCoarse: true, hoverHover: false })).toBe(true);
  });
});
