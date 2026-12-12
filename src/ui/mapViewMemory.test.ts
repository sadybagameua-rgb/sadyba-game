import { describe, expect, it } from 'vitest';
import { createMapViewMemory } from './mapViewMemory';

describe('пам’ять вигляду мапи', () => {
  it('зберігає незалежні види областей і відновлює їх зі сховища', () => {
    let data: string | null = null;
    const storage = {
      getItem: () => data,
      setItem: (_key: string, value: string) => { data = value; },
    };
    const memory = createMapViewMemory(storage);
    memory.set('UA-32', { zoom: 4, cx: 300, cy: 400 });
    memory.set('UA-05', { zoom: 2, cx: 100, cy: 200 });
    const restored = createMapViewMemory(storage);
    expect(restored.get('UA-32')).toEqual({ zoom: 4, cx: 300, cy: 400 });
    expect(restored.get('UA-05')).toEqual({ zoom: 2, cx: 100, cy: 200 });
  });

  it('ігнорує пошкоджені дані й невідомі області', () => {
    const memory = createMapViewMemory({
      getItem: () => JSON.stringify({ 'UA-32': { zoom: -1, cx: 0, cy: 0 }, 'UA-99': { zoom: 1, cx: 0, cy: 0 } }),
      setItem: () => {},
    });
    expect(memory.get('UA-32')).toBeUndefined();
    expect(memory.get('UA-99')).toBeUndefined();
    expect(() => memory.set('UA-99', { zoom: 1, cx: 0, cy: 0 })).toThrow('MAP_VIEW_MEMORY_INVALID');
  });

  it('продовжує працювати без доступного сховища', () => {
    const memory = createMapViewMemory(null);
    memory.set('UA-32', { zoom: 2, cx: 1, cy: 2 });
    const copy = memory.get('UA-32')!;
    copy.cx = 100;
    expect(memory.get('UA-32')?.cx).toBe(1);
  });
});
