import { describe, expect, it } from 'vitest';
import { viewOffsetFor } from './viewOffset';

describe('зсув камери для видимої області сцени', () => {
  it('центрує сцену між бічними шухлядою та рейкою і вертикальними перекриттями', () => {
    expect(viewOffsetFor(
      { width: 852, height: 393 },
      { top: 56, bottom: 72, left: 64, right: 300 },
    )).toEqual({
      fullWidth: 852, fullHeight: 393, x: 118, y: 8, width: 852, height: 393,
    });
  });

  it('keeps the view centered when there are no insets', () => {
    expect(viewOffsetFor(
      { width: 1280, height: 800 },
      { top: 0, bottom: 0, left: 0, right: 0 },
    )).toEqual({
      fullWidth: 1280, fullHeight: 800, x: 0, y: 0, width: 1280, height: 800,
    });
  });
});
