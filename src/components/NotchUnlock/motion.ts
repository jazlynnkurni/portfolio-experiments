// Shared timing for the notch unlock. Her ease-out, a bezier that feels like a
// spring: cubic-bezier(0.2, 0.8, 0.1, 1).

const sample = (a: number, b: number, u: number) =>
  3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u;

export function bezier(x1: number, y1: number, x2: number, y2: number) {
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let u = t;
    for (let i = 0; i < 22; i++) {
      u = (lo + hi) / 2;
      if (sample(x1, x2, u) < t) lo = u;
      else hi = u;
    }
    return sample(y1, y2, u);
  };
}

export const ease = bezier(0.2, 0.8, 0.1, 1);

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** shortest signed angle from a to b, radians */
export function wrapAngle(d: number) {
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export const PAPER = "#FAF9F7";
export const INK = "#14171B";
export const GOLD = "#A99939";
export const PLUM = "#340414";
