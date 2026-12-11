export type SoundCue = 'tap' | 'success' | 'error' | 'day' | 'harvest' | 'cash' | 'tip';

export interface CueEnvelope {
  durationMs: number;
  startHz: number;
  endHz: number;
  volume: number;
}

const ENVELOPES: Record<SoundCue, CueEnvelope> = {
  tap: { durationMs: 60, startHz: 260, endHz: 320, volume: 0.08 },
  success: { durationMs: 180, startHz: 420, endHz: 660, volume: 0.14 },
  error: { durationMs: 160, startHz: 240, endHz: 140, volume: 0.12 },
  day: { durationMs: 240, startHz: 360, endHz: 420, volume: 0.08 },
  harvest: { durationMs: 320, startHz: 330, endHz: 520, volume: 0.16 },
  cash: { durationMs: 220, startHz: 620, endHz: 780, volume: 0.14 },
  tip: { durationMs: 260, startHz: 440, endHz: 550, volume: 0.1 },
};

export function cueEnvelope(cue: SoundCue): CueEnvelope {
  return { ...ENVELOPES[cue] };
}

type AudioLike = Pick<AudioContext, 'currentTime' | 'destination' | 'createOscillator' | 'createGain'>;

export function createCuePlayer(
  isEnabled: () => boolean,
  createContext: () => AudioLike,
): (cue: SoundCue) => void {
  let context: AudioLike | null = null;
  return (cue) => {
    if (!isEnabled()) return;
    context ??= createContext();
    const envelope = cueEnvelope(cue);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    const end = start + envelope.durationMs / 1000;
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(envelope.startHz, start);
    oscillator.frequency.linearRampToValueAtTime(envelope.endHz, end);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(envelope.volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
  };
}

export function soundEnabled(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  return storage?.getItem('sadyba.pref.sfx') !== 'false';
}

export function setSoundEnabled(enabled: boolean, storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  storage?.setItem('sadyba.pref.sfx', String(enabled));
}

const play = createCuePlayer(soundEnabled, () => {
  const Constructor = window.AudioContext;
  return new Constructor();
});

export function playCue(cue: SoundCue): void {
  if (typeof window === 'undefined' || !('AudioContext' in window) || !soundEnabled()) return;
  try {
    play(cue);
  } catch {
    // Audio is an optional enhancement and may be unavailable or blocked by the browser.
  }
}
