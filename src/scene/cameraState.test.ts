import { describe, expect, it } from 'vitest';
import { readSceneCamera, writeSceneCamera } from './cameraState';

describe('камера садиби в сесії', () => {
  it('зберігає й відновлює камеру та обмежує наближення', () => {
    let value = '';
    const storage = {
      getItem: () => value,
      setItem: (_key: string, next: string) => { value = next; },
    };
    writeSceneCamera(storage, { azimuth: 1, elevation: 0.5, distance: 10 });
    expect(readSceneCamera(storage)).toEqual({ azimuth: 1, elevation: 0.5, distance: 14 });
  });

  it('ігнорує пошкоджені дані або недоступне сховище', () => {
    expect(readSceneCamera({ getItem: () => '{' })).toBeNull();
    expect(readSceneCamera({ getItem: () => '{"azimuth":1,"elevation":null,"distance":31}' })).toBeNull();
    expect(readSceneCamera({ getItem: () => { throw new Error('blocked'); } })).toBeNull();
    expect(() => writeSceneCamera({ setItem: () => { throw new Error('blocked'); } }, {
      azimuth: 0, elevation: 0.5, distance: 31,
    })).not.toThrow();
  });
});
