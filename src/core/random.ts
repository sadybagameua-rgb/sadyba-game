export function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function uniform01(key: string): number {
  return mulberry32(hash32(key))();
}

export function gaussian01(key: string): number {
  const next = mulberry32(hash32(key));
  const u1 = 1 - next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * next());
}
