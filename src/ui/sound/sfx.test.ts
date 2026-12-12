import { describe, expect, it, vi } from 'vitest';
import { createCuePlayer, cueEnvelope, setSoundEnabled, soundEnabled } from './sfx';

describe('синтезовані звукові сигнали', () => {
  it('обмежує частоти, тривалість і гучність', () => {
    for (const cue of ['tap', 'success', 'error', 'day', 'harvest', 'cash', 'tip', 'select', 'alert', 'zoom'] as const) {
      const envelope = cueEnvelope(cue);
      expect(envelope.durationMs).toBeGreaterThanOrEqual(60);
      expect(envelope.durationMs).toBeLessThanOrEqual(400);
      expect(envelope.startHz).toBeGreaterThan(0);
      expect(envelope.endHz).toBeLessThan(1_200);
      expect(envelope.volume).toBeLessThanOrEqual(0.2);
    }
  });

  it('не створює аудіоконтекст, коли сигнали вимкнені', () => {
    const createContext = vi.fn();
    const play = createCuePlayer(() => false, createContext);
    play('success');
    expect(createContext).not.toHaveBeenCalled();
  });

  it('не створює аудіоконтекст до першого жесту для нових сигналів', () => {
    const createContext = vi.fn();
    const play = createCuePlayer(() => true, createContext, () => false);
    for (const cue of ['select', 'alert', 'zoom', 'tap'] as const) play(cue);
    expect(createContext).not.toHaveBeenCalled();
  });

  it('не запускає сигнали після вимкнення налаштування', () => {
    let enabled = true;
    const start = vi.fn();
    const parameter = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
    const context = {
      currentTime: 0,
      destination: {} as AudioDestinationNode,
      createOscillator: () => ({ type: 'sine', frequency: parameter, connect: vi.fn(), start, stop: vi.fn() }) as unknown as OscillatorNode,
      createGain: () => ({ gain: parameter, connect: vi.fn() }) as unknown as GainNode,
    };
    const play = createCuePlayer(() => enabled, () => context);
    play('select');
    enabled = false;
    play('select');
    play('alert');
    play('zoom');
    play('tap');
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('зберігає перемикач у налаштуваннях пристрою', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    expect(soundEnabled(storage)).toBe(true);
    setSoundEnabled(false, storage);
    expect(soundEnabled(storage)).toBe(false);
  });
});
