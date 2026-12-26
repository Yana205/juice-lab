import { describe, expect, it } from 'vitest';
import { COLS, ROWS } from '../src/core/game';
import { computeLayout, type Rect } from '../src/core/layout';

const inside = (r: Rect, w: number, h: number) =>
  r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 0.001 && r.y + r.h <= h + 0.001;
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w - 0.001 && b.x < a.x + a.w - 0.001 && a.y < b.y + b.h - 0.001 && b.y < a.y + a.h - 0.001;

const SIZES: [string, number, number][] = [
  ['phone portrait', 390, 796],
  ['small phone portrait', 320, 520],
  ['phone landscape', 844, 342],
  ['desktop with docked panel', 920, 672],
  ['tablet portrait', 768, 976],
  ['wide desktop', 1600, 850],
];

describe('layout', () => {
  for (const [name, w, h] of SIZES) {
    it(`fits everything on screen without overlaps: ${name} (${w}x${h})`, () => {
      const l = computeLayout(w, h);
      const rects = [l.board, l.wallet, l.energy, l.orders[0], l.orders[1], l.gen];
      for (const r of rects) expect(inside(r, w, h)).toBe(true);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false);
      }
      expect(l.board.w).toBeCloseTo(l.cell * COLS);
      expect(l.board.h).toBeCloseTo(l.cell * ROWS);
    });
  }

  it('picks portrait or landscape from the aspect ratio', () => {
    expect(computeLayout(390, 796).portrait).toBe(true);
    expect(computeLayout(844, 342).portrait).toBe(false);
  });

  it('keeps cells big enough to touch on a phone', () => {
    expect(computeLayout(390, 796).cell).toBeGreaterThanOrEqual(56);
    expect(computeLayout(844, 342).cell).toBeGreaterThanOrEqual(44);
  });
});
