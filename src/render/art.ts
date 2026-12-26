/**
 * All art is drawn in code (Canvas 2D) into one texture atlas at startup.
 * Style rules, so the set reads as one family:
 *   - one outline color and one outline weight (LW) on every shape
 *   - top-to-bottom two tone gradients instead of flat fills
 *   - one white gloss blob, top left
 *   - a limited palette (see palette.ts)
 * One atlas also means the board, HUD and particles share a texture and batch together.
 */
import { PAL } from './palette';

type Ctx = CanvasRenderingContext2D;
type PathFn = (c: Ctx) => void;

/** Outline weight in art units (every sprite is drawn in a 100 unit box). */
const LW = 4.5;
const TAU = Math.PI * 2;

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Atlas {
  canvas: HTMLCanvasElement;
  regions: Record<string, Region>;
}

function grad(c: Ctx, top: string, bottom: string, y0 = -45, y1 = 45): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

/** Fill with a two tone gradient, then the family outline. */
function sticker(c: Ctx, path: PathFn, top: string, bottom: string, y0 = -45, y1 = 45): void {
  c.beginPath();
  path(c);
  c.fillStyle = grad(c, top, bottom, y0, y1);
  c.fill();
  c.lineWidth = LW;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.strokeStyle = PAL.outline;
  c.stroke();
}

function gloss(c: Ctx, x: number, y: number, rx: number, ry: number, rot = -0.6, alpha = 0.55): void {
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fill();
  c.restore();
}

/** Two eyes, a smile and cheeks. Small on purpose: charm, not a mascot. */
function face(c: Ctx, x: number, y: number, s = 1): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = PAL.outline;
  for (const dx of [-8, 8]) {
    c.beginPath();
    c.ellipse(dx, 0, 2.8, 3.8, 0, 0, TAU);
    c.fill();
  }
  c.fillStyle = '#ffffff';
  for (const dx of [-8, 8]) {
    c.beginPath();
    c.arc(dx - 0.9, -1.4, 1.1, 0, TAU);
    c.fill();
  }
  c.strokeStyle = PAL.outline;
  c.lineWidth = 2.2;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(0, 2.5, 4, 0.15 * Math.PI, 0.85 * Math.PI);
  c.stroke();
  c.globalAlpha = 0.45;
  c.fillStyle = PAL.coral;
  for (const dx of [-14, 14]) {
    c.beginPath();
    c.ellipse(dx, 5, 3.6, 2.4, 0, 0, TAU);
    c.fill();
  }
  c.restore();
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.roundRect(x, y, w, h, r);
}

function star4(c: Ctx, cx: number, cy: number, r: number, pinch: number): void {
  c.moveTo(cx, cy - r);
  c.quadraticCurveTo(cx + pinch, cy - pinch, cx + r, cy);
  c.quadraticCurveTo(cx + pinch, cy + pinch, cx, cy + r);
  c.quadraticCurveTo(cx - pinch, cy + pinch, cx - r, cy);
  c.quadraticCurveTo(cx - pinch, cy - pinch, cx, cy - r);
  c.closePath();
}

// ---------------------------------------------------------------- merge chain

const drawSpark: PathFn = (c) => {
  sticker(c, (p) => star4(p, 0, 0, 41, 13), '#fff0a8', PAL.gold);
  gloss(c, -9, -12, 5, 9, 0.5);
  face(c, 0, 3, 0.8);
};

const drawDewdrop: PathFn = (c) => {
  sticker(
    c,
    (p) => {
      p.moveTo(0, -42);
      p.bezierCurveTo(5, -22, 31, -8, 31, 13);
      p.bezierCurveTo(31, 31, 17, 42, 0, 42);
      p.bezierCurveTo(-17, 42, -31, 31, -31, 13);
      p.bezierCurveTo(-31, -8, -5, -22, 0, -42);
      p.closePath();
    },
    '#b5ebff',
    PAL.sky,
  );
  gloss(c, -14, 2, 5, 10, 0.35);
  face(c, 0, 17);
};

const drawSprout: PathFn = (c) => {
  const leaf = (dir: number) =>
    sticker(
      c,
      (p) => {
        p.moveTo(0, -6);
        p.quadraticCurveTo(dir * 34, -8, dir * 34, -40);
        p.quadraticCurveTo(dir * 4, -40, 0, -6);
        p.closePath();
      },
      '#c9f59a',
      PAL.leaf,
      -40,
      0,
    );
  leaf(-1);
  leaf(1);
  sticker(c, (p) => p.arc(0, 15, 27, 0, TAU), '#a8f5d0', PAL.mint, -12, 42);
  gloss(c, -12, 4, 5, 8, 0.6);
  face(c, 0, 17);
};

const drawBlossom: PathFn = (c) => {
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 5;
    const x = Math.cos(a) * 23;
    const y = Math.sin(a) * 23;
    sticker(c, (p) => p.arc(x, y, 18, 0, TAU), '#ffd0de', PAL.pink, y - 18, y + 18);
  }
  sticker(c, (p) => p.arc(0, 0, 18, 0, TAU), '#fff0a8', PAL.gold, -18, 18);
  gloss(c, -22, -24, 4, 7, 0.6, 0.5);
  face(c, 0, 0, 0.78);
};

const drawToadstool: PathFn = (c) => {
  sticker(c, (p) => roundRect(p, -16, -4, 32, 46, 13), '#fffaf0', PAL.cream, 0, 42);
  const cap: PathFn = (p) => {
    p.moveTo(-43, 4);
    p.bezierCurveTo(-43, -52, 43, -52, 43, 4);
    p.quadraticCurveTo(0, 17, -43, 4);
    p.closePath();
  };
  sticker(c, cap, '#ffa693', PAL.coral, -42, 10);
  c.save();
  c.beginPath();
  cap(c);
  c.clip();
  c.fillStyle = '#fff6e0';
  for (const [x, y, r] of [[-20, -12, 8], [10, -26, 7], [25, -4, 6], [-6, 6, 4]]) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  c.restore();
  gloss(c, -26, -22, 4, 8, 0.8, 0.45);
  face(c, 0, 24, 0.78);
};

const drawLantern: PathFn = (c) => {
  c.beginPath();
  c.arc(0, -33, 10, Math.PI, TAU);
  c.lineWidth = LW;
  c.lineCap = 'round';
  c.strokeStyle = PAL.outline;
  c.stroke();
  sticker(c, (p) => roundRect(p, -29, -24, 58, 58, 17), '#d6c5ff', PAL.lavender, -24, 34);
  sticker(c, (p) => roundRect(p, -21, -33, 42, 12, 5), '#b79cff', '#7a5cd6', -33, -21);
  sticker(c, (p) => roundRect(p, -23, 30, 46, 11, 5), '#b79cff', '#7a5cd6', 30, 41);
  c.beginPath();
  roundRect(c, -18, -14, 36, 38, 11);
  c.fillStyle = grad(c, '#fffbe0', PAL.gold, -14, 24);
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = PAL.outline;
  c.stroke();
  gloss(c, -22, -6, 3, 8, 0.2, 0.5);
  face(c, 0, 6, 0.8);
};

const drawMoon: PathFn = (c) => {
  const r1 = 39;
  const r2 = 31;
  const dx = 17;
  const dy = -10;
  const d = Math.hypot(dx, dy);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const theta = Math.atan2(dy, dx);
  const alpha = Math.acos(a / r1);
  const beta = Math.acos((d - a) / r2);
  sticker(
    c,
    (p) => {
      p.arc(0, 0, r1, theta + alpha, theta - alpha + TAU, false);
      p.arc(dx, dy, r2, theta + Math.PI + beta, theta + Math.PI - beta, true);
      p.closePath();
    },
    '#fffdf0',
    '#ffe08a',
  );
  gloss(c, -26, -14, 4, 9, 0.5);
  face(c, -17, 12, 0.8);
  sticker(c, (p) => star4(p, 22, -14, 12, 4), '#fff0a8', PAL.gold, -26, -2);
};

export const ITEM_DRAWERS: PathFn[] = [drawSpark, drawDewdrop, drawSprout, drawBlossom, drawToadstool, drawLantern, drawMoon];

// ---------------------------------------------------------------------- chest
// Drawn in a 200 x 140 unit box, origin at the center of the box.

const chestBands = (c: Ctx, y: number, h: number): void => {
  c.fillStyle = grad(c, '#ffe08a', PAL.goldDark, y, y + h);
  for (const x of [-66, 50]) c.fillRect(x, y, 16, h);
};

const drawChestBack: PathFn = (c) => {
  // The dark inside of the chest, only visible once the lid lifts.
  c.beginPath();
  roundRect(c, -84, -34, 168, 60, 10);
  c.fillStyle = grad(c, '#1c1230', '#4a2f1a', -34, 26);
  c.fill();
  c.lineWidth = LW;
  c.strokeStyle = PAL.outline;
  c.stroke();
  // Warm glow from the treasure inside.
  const g = c.createRadialGradient(0, 22, 4, 0, 22, 80);
  g.addColorStop(0, 'rgba(255, 224, 138, 0.95)');
  g.addColorStop(1, 'rgba(255, 201, 77, 0)');
  c.save();
  c.beginPath();
  roundRect(c, -82, -32, 164, 56, 9);
  c.clip();
  c.fillStyle = g;
  c.fillRect(-90, -40, 180, 80);
  c.restore();
};

const drawChestBase: PathFn = (c) => {
  const body: PathFn = (p) => roundRect(p, -90, -22, 180, 86, 16);
  c.beginPath();
  body(c);
  c.fillStyle = grad(c, '#63d8d2', PAL.tealDark, -22, 64);
  c.fill();
  c.save();
  c.beginPath();
  body(c);
  c.clip();
  chestBands(c, -22, 86);
  // Rim along the opening.
  c.fillStyle = grad(c, '#fff0a8', PAL.gold, -22, -8);
  c.fillRect(-90, -22, 180, 14);
  c.restore();
  c.beginPath();
  body(c);
  c.lineWidth = LW;
  c.strokeStyle = PAL.outline;
  c.stroke();
  c.beginPath();
  c.moveTo(-88, -8);
  c.lineTo(88, -8);
  c.lineWidth = 3;
  c.stroke();
  gloss(c, -78, 10, 3, 14, 0, 0.35);
};

const drawChestLid: PathFn = (c) => {
  const lid: PathFn = (p) => {
    p.moveTo(-94, 22);
    p.lineTo(-94, -6);
    p.bezierCurveTo(-94, -56, 94, -56, 94, -6);
    p.lineTo(94, 22);
    p.quadraticCurveTo(94, 30, 86, 30);
    p.lineTo(-86, 30);
    p.quadraticCurveTo(-94, 30, -94, 22);
    p.closePath();
  };
  c.beginPath();
  lid(c);
  c.fillStyle = grad(c, '#8ae8de', PAL.teal, -46, 30);
  c.fill();
  c.save();
  c.beginPath();
  lid(c);
  c.clip();
  chestBands(c, -60, 100);
  c.fillStyle = grad(c, '#fff0a8', PAL.gold, 14, 30);
  c.fillRect(-100, 14, 200, 20);
  c.restore();
  c.beginPath();
  lid(c);
  c.lineWidth = LW;
  c.strokeStyle = PAL.outline;
  c.stroke();
  c.beginPath();
  c.moveTo(-92, 14);
  c.lineTo(92, 14);
  c.lineWidth = 3;
  c.stroke();
  gloss(c, -40, -30, 26, 5, -0.25, 0.4);
  // Lock plate with a keyhole.
  sticker(c, (p) => roundRect(p, -15, 6, 30, 34, 8), '#fff0a8', PAL.goldDark, 6, 40);
  c.fillStyle = PAL.outline;
  c.beginPath();
  c.arc(0, 19, 4.5, 0, TAU);
  c.fill();
  c.fillRect(-2, 20, 4, 11);
};

// ------------------------------------------------------------------ UI pieces

const drawCoin: PathFn = (c) => {
  sticker(c, (p) => p.arc(0, 0, 40, 0, TAU), '#fff0a8', PAL.gold, -40, 40);
  c.beginPath();
  c.arc(0, 0, 28, 0, TAU);
  c.lineWidth = 4;
  c.strokeStyle = PAL.goldDark;
  c.stroke();
  c.beginPath();
  star4(c, 0, 0, 16, 5);
  c.fillStyle = '#fff6c8';
  c.fill();
  gloss(c, -18, -22, 4, 9, 0.8, 0.6);
};

const drawBolt: PathFn = (c) => {
  sticker(
    c,
    (p) => {
      p.moveTo(8, -42);
      p.lineTo(-24, 6);
      p.lineTo(-4, 6);
      p.lineTo(-12, 42);
      p.lineTo(24, -8);
      p.lineTo(4, -8);
      p.closePath();
    },
    '#b5ebff',
    PAL.sky,
  );
};

const drawCheck: PathFn = (c) => {
  sticker(c, (p) => p.arc(0, 0, 36, 0, TAU), '#a8f5d0', PAL.mint, -36, 36);
  c.beginPath();
  c.moveTo(-16, 2);
  c.lineTo(-4, 14);
  c.lineTo(18, -12);
  c.lineWidth = 9;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#ffffff';
  c.stroke();
};

/** The generator: a clay pot that sneezes sparks. */
const drawPot: PathFn = (c) => {
  c.beginPath();
  c.ellipse(0, -14, 30, 9, 0, 0, TAU);
  c.fillStyle = '#3a2440';
  c.fill();
  sticker(
    c,
    (p) => {
      p.moveTo(-32, -10);
      p.lineTo(-26, 34);
      p.quadraticCurveTo(-24, 42, -14, 42);
      p.lineTo(14, 42);
      p.quadraticCurveTo(24, 42, 26, 34);
      p.lineTo(32, -10);
      p.closePath();
    },
    '#ffa693',
    PAL.coral,
    -10,
    42,
  );
  sticker(c, (p) => roundRect(p, -38, -20, 76, 16, 8), '#ffc0b0', '#f2604f', -20, -4);
  gloss(c, -24, 12, 3, 10, 0.1, 0.4);
  face(c, 0, 16, 0.9);
  sticker(c, (p) => star4(p, 0, -34, 11, 3.5), '#fff0a8', PAL.gold, -45, -23);
  sticker(c, (p) => star4(p, -22, -30, 6, 2), '#fff0a8', PAL.gold, -36, -24);
  sticker(c, (p) => star4(p, 23, -31, 7, 2.3), '#fff0a8', PAL.gold, -38, -24);
};

// ----------------------------------------------------- white, tintable pieces

const drawTile: PathFn = (c) => {
  // White so it can be tinted. A darker lip at the bottom gives the board depth.
  c.beginPath();
  roundRect(c, -46, -46, 92, 92, 18);
  c.fillStyle = '#c9c9c9';
  c.fill();
  c.beginPath();
  roundRect(c, -46, -46, 92, 86, 18);
  c.fillStyle = '#ffffff';
  c.fill();
};

const drawGlow: PathFn = (c) => {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 48);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(-50, -50, 100, 100);
};

const drawSparkle: PathFn = (c) => {
  drawGlow(c);
  c.beginPath();
  star4(c, 0, 0, 46, 5);
  c.fillStyle = '#ffffff';
  c.fill();
};

const drawRing: PathFn = (c) => {
  c.beginPath();
  c.arc(0, 0, 40, 0, TAU);
  c.lineWidth = 7;
  c.strokeStyle = '#ffffff';
  c.stroke();
};

const drawConfetti: PathFn = (c) => {
  c.beginPath();
  roundRect(c, -36, -20, 72, 40, 10);
  c.fillStyle = '#ffffff';
  c.fill();
};

const drawShadow: PathFn = (c) => {
  c.save();
  c.scale(1, 0.34);
  const g = c.createRadialGradient(0, 0, 4, 0, 0, 48);
  g.addColorStop(0, 'rgba(20,10,35,0.55)');
  g.addColorStop(1, 'rgba(20,10,35,0)');
  c.fillStyle = g;
  c.fillRect(-50, -150, 100, 300);
  c.restore();
};

const drawWhite: PathFn = (c) => {
  c.fillStyle = '#ffffff';
  c.fillRect(-50, -50, 100, 100);
};

/** Names of the item textures, index 0 is tier 1. */
export const itemKey = (tier: number): string => `item${tier}`;

/**
 * Build the atlas. Each sprite gets a cell of w x h pixels and is drawn in a
 * box `unitsW` art units wide, centered in that cell.
 */
export function buildAtlas(): Atlas {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const regions: Record<string, Region> = {};
  const PAD = 4;
  let cx = PAD;
  let cy = PAD;
  let rowH = 0;

  const add = (name: string, w: number, h: number, unitsW: number, draw: PathFn): void => {
    if (cx + w + PAD > canvas.width) {
      cx = PAD;
      cy += rowH + PAD;
      rowH = 0;
    }
    if (cy + h + PAD > canvas.height) throw new Error(`Atlas is full, cannot place ${name}`);
    regions[name] = { x: cx, y: cy, w, h };
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, w, h);
    ctx.clip();
    ctx.translate(cx + w / 2, cy + h / 2);
    const s = w / unitsW;
    ctx.scale(s, s);
    draw(ctx);
    ctx.restore();
    cx += w + PAD;
    rowH = Math.max(rowH, h);
  };

  // Order matters for the shelf packer: row 1 is 192 px tall, row 2 is 280 px tall.
  ITEM_DRAWERS.forEach((draw, i) => add(itemKey(i + 1), 192, 192, 100, draw));
  add('coin', 96, 96, 100, drawCoin);
  add('bolt', 96, 96, 100, drawBolt);
  add('check', 96, 96, 100, drawCheck);
  add('tile', 128, 128, 100, drawTile);
  add('glow', 128, 128, 100, drawGlow);
  add('sparkle', 96, 96, 100, drawSparkle);
  add('chestBack', 400, 280, 200, drawChestBack);
  add('chestBase', 400, 280, 200, drawChestBase);
  add('chestLid', 400, 280, 200, drawChestLid);
  add('pot', 224, 224, 100, drawPot);
  add('ring', 128, 128, 100, drawRing);
  add('confetti', 48, 48, 100, drawConfetti);
  add('shadow', 128, 128, 100, drawShadow);
  add('white', 16, 16, 100, drawWhite);
  return { canvas, regions };
}
