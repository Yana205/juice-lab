/**
 * Responsive layout as pure math: given the canvas size, where does everything go.
 * Portrait stacks HUD, orders, board, generator. Landscape puts HUD, orders and the
 * generator in a side column and gives the board the full height.
 */
import { clamp } from './easing';
import { COLS, ROWS } from './game';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  w: number;
  h: number;
  portrait: boolean;
  cell: number;
  board: Rect;
  wallet: Rect;
  energy: Rect;
  orders: [Rect, Rect];
  gen: Rect;
  /** Where the reward chest sits. */
  center: { x: number; y: number };
  chestW: number;
}

export function computeLayout(w: number, h: number): Layout {
  const portrait = h >= w * 1.05;
  const center = { x: w / 2, y: h * 0.56 };
  const chestW = Math.min(w * 0.6, h * 0.4, 300);
  if (portrait) {
    // Keep a phone-like column even on a tall tablet or a narrow desktop window.
    const cw = Math.min(w, h * 0.66);
    const ox = (w - cw) / 2;
    const m = clamp(cw * 0.03, 8, 16);
    const barH = clamp(h * 0.058, 38, 50);
    const pillW = Math.min((cw - 3 * m) / 2, 190);
    const wallet = { x: ox + m, y: m, w: pillW, h: barH };
    const energy = { x: ox + cw - m - pillW, y: m, w: pillW, h: barH };
    const orderH = clamp(h * 0.105, 60, 92);
    const orderW = (cw - 3 * m) / 2;
    const ordersY = m + barH + m * 0.8;
    const orders: [Rect, Rect] = [
      { x: ox + m, y: ordersY, w: orderW, h: orderH },
      { x: ox + 2 * m + orderW, y: ordersY, w: orderW, h: orderH },
    ];
    const genSize = clamp(h * 0.125, 66, 112);
    const gen = { x: w / 2 - genSize / 2, y: h - m - genSize, w: genSize, h: genSize };
    const top = ordersY + orderH + m;
    const bottom = gen.y - m * 0.6;
    const cell = Math.max(24, Math.min((cw - 2 * m) / COLS, (bottom - top) / ROWS, 110));
    const bw = cell * COLS;
    const bh = cell * ROWS;
    const board = { x: (w - bw) / 2, y: top + (bottom - top - bh) / 2, w: bw, h: bh };
    return { w, h, portrait, cell, board, wallet, energy, orders, gen, center, chestW };
  }
  const m = clamp(h * 0.03, 8, 14);
  const sw = clamp(w * 0.32, 180, 300);
  const barH = clamp(h * 0.1, 34, 48);
  const wallet = { x: m, y: m, w: sw, h: barH };
  const energy = { x: m, y: m * 1.6 + barH, w: sw, h: barH };
  const genSize = clamp(h * 0.24, 62, 120);
  const gen = { x: m + sw / 2 - genSize / 2, y: h - m - genSize, w: genSize, h: genSize };
  const ordersTop = energy.y + barH + m;
  const orderH = clamp((gen.y - ordersTop - m * 1.6) / 2, 44, 92);
  const orders: [Rect, Rect] = [
    { x: m, y: ordersTop, w: sw, h: orderH },
    { x: m, y: ordersTop + orderH + m * 0.6, w: sw, h: orderH },
  ];
  const areaX = sw + 2 * m;
  const areaW = w - areaX - m;
  const cell = Math.max(24, Math.min(areaW / COLS, (h - 2 * m) / ROWS, 110));
  const bw = cell * COLS;
  const bh = cell * ROWS;
  const board = { x: areaX + (areaW - bw) / 2, y: (h - bh) / 2, w: bw, h: bh };
  return { w, h, portrait, cell, board, wallet, energy, orders, gen, center, chestW };
}
