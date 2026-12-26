/** Easing curves, all map t in [0, 1] to a value that starts at 0 and ends at 1. */
export type EasingFn = (t: number) => number;

const c1 = 1.70158;
const c3 = c1 + 1;
const c4 = (2 * Math.PI) / 3;

export const Easings = {
  linear: (t: number) => t,
  quadOut: (t: number) => 1 - (1 - t) * (1 - t),
  cubicOut: (t: number) => 1 - Math.pow(1 - t, 3),
  /** Overshoots a little, then settles. The classic "pop". */
  backOut: (t: number) => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2),
  /** Rings like a spring. Loud, use on small things. */
  elasticOut: (t: number) =>
    t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1,
  bounceOut: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
} satisfies Record<string, EasingFn>;

export type EasingName = keyof typeof Easings;
export const EASING_NAMES = Object.keys(Easings) as EasingName[];

/** Fixed helper curves used by the sequences (not user selectable). */
export const cubicOut: EasingFn = (t) => 1 - Math.pow(1 - t, 3);
export const quadIn: EasingFn = (t) => t * t;
export const cubicIn: EasingFn = (t) => t * t * t;
export const backIn: EasingFn = (t) => c3 * t * t * t - c1 * t * t;
export const sineInOut: EasingFn = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const cubicInOut: EasingFn = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
