/**
 * Seeded random numbers. Whole-number arithmetic only, so every device draws the same ones.
 * A seed has named streams ("dice", "bot"), and drawing from one never moves another.
 */
export type Rng = { next(): number; below(n: number): number };

export function mix(h: number, v: number) {
  h = Math.imul(h ^ v, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca77);
  return (h ^ (h >>> 13)) >>> 0;
}
export function hashText(text: string, h = 0x811c9dc5) {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** sfc32: small, fast and well tested. */
export function rng(seed: number, stream: string, ...more: number[]): Rng {
  let a = hashText(stream), b = seed >>> 0, c = more.reduce(mix, 0x2545f491), d = 1;
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = ((c << 21) | (c >>> 11)) + t | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 15; i++) next();
  return {
    next,
    /** An even draw from 0 to n - 1. The few numbers that would tilt it are drawn again. */
    below(n) {
      const fair = 0x1_0000_0000 - (0x1_0000_0000 % n);
      let v = next();
      while (v >= fair) v = next();
      return v % n;
    },
  };
}
