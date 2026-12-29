export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const dampAngle = (a: number, b: number, rate: number, dt: number) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));

export function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise2(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}

export function fbm(x: number, y: number, octaves: number) {
  let a = 0.5, s = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise2(x, y);
    const nx = x * 1.62 + y * 1.18 + 17.3;
    y = y * 1.62 - x * 1.18 + 9.1;
    x = nx;
    a *= 0.5;
  }
  return s;
}

/** Ridged multifractal, roughly 0..1. Produces sharp mountain crests. */
export function ridged(x: number, y: number, octaves: number) {
  let a = 0.5, s = 0, w = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise2(x, y));
    n = n * n * w;
    w = clamp(n * 1.9, 0, 1);
    s += a * n;
    const nx = x * 1.6 + y * 1.2 + 31.7;
    y = y * 1.6 - x * 1.2 + 11.9;
    x = nx;
    a *= 0.5;
  }
  return s;
}
