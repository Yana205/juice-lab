/**
 * Board view: tiles, item sprites, drag and drop, and the small-scale juice
 * (pick up, landing squash, merge pop). It never changes game state itself:
 * it sends commands to the core and animates the events that come back.
 */
import { Container, Sprite, Text } from 'pixi.js';
import { clamp, cubicIn, cubicOut, Easings, lerp, quadIn } from '../core/easing';
import { COLS, MAX_TIER, ROWS, type GameEvents } from '../core/game';
import { itemKey } from './art';
import type { StageCtx } from './context';
import { FONT, hex, PAL, TIER_COLORS } from './palette';
import type { Tween } from './tween';

interface ItemView {
  root: Container;
  shadow: Sprite;
  body: Sprite;
  tier: number;
  move?: Tween;
  pop?: Tween;
}

const TILE_A = hex(PAL.tileA);
const TILE_B = hex(PAL.tileB);
const TILE_HOVER = 0x8a74c4;

export class BoardView {
  private tiles: Sprite[] = [];
  private items = new Map<number, ItemView>();
  private drag: { view: ItemView; from: number; lastX: number; tilt: number } | null = null;
  private hoverCell = -1;
  private idleMs = 0;

  constructor(private s: StageCtx) {
    for (let i = 0; i < COLS * ROWS; i++) {
      const tile = new Sprite(s.tex('tile'));
      tile.anchor.set(0.5);
      this.tiles.push(tile);
      s.layers.board.addChild(tile);
    }
    const bus = s.game.bus;
    bus.on('reset', () => this.rebuild());
    bus.on('spawned', (e) => this.onSpawned(e));
    bus.on('moved', (e) => this.onMoved(e));
    bus.on('swapped', (e) => this.onSwapped(e));
    bus.on('merged', (e) => this.onMerged(e));
    bus.on('orderDelivered', (e) => this.onDelivered(e));
    bus.on('chestOpened', (e) => {
      // The bonus item is already in the state. Keep it hidden until the reward
      // sequence lands it on the board.
      if (e.bonusCell >= 0) this.createItem(e.bonusCell, e.reward.bonusTier).root.visible = false;
    });
    this.rebuild();
  }

  // ------------------------------------------------------------------ geometry

  cellCenter(cell: number): { x: number; y: number } {
    const { board, cell: size } = this.s.layout;
    return { x: board.x + ((cell % COLS) + 0.5) * size, y: board.y + (Math.floor(cell / COLS) + 0.5) * size };
  }

  cellAt(x: number, y: number): number {
    const { board, cell: size } = this.s.layout;
    const col = Math.floor((x - board.x) / size);
    const row = Math.floor((y - board.y) / size);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return -1;
    return row * COLS + col;
  }

  private get itemSize(): number {
    return this.s.layout.cell * 0.94;
  }

  layout(): void {
    const size = this.s.layout.cell;
    this.tiles.forEach((tile, i) => {
      const c = this.cellCenter(i);
      tile.position.set(c.x, c.y);
      tile.width = tile.height = size * 1.04;
      tile.tint = (i + Math.floor(i / COLS)) % 2 === 0 ? TILE_A : TILE_B;
    });
    for (const [cell, view] of this.items) {
      this.s.tweens.cancel(view.move);
      const c = this.cellCenter(cell);
      view.root.position.set(c.x, c.y);
      this.sizeItem(view);
    }
  }

  // --------------------------------------------------------------------- items

  private sizeItem(view: ItemView): void {
    const size = this.itemSize;
    view.body.y = size * 0.42;
    view.shadow.width = size * 0.82;
    view.shadow.height = size * 0.82;
    view.shadow.y = size * 0.4;
    this.setScale(view, 1, 1);
  }

  /** Scale around the item's feet, so squash and stretch stay grounded. */
  private setScale(view: ItemView, sx: number, sy: number): void {
    const base = this.itemSize / view.body.texture.width;
    view.body.scale.set(base * sx, base * sy);
  }

  private createItem(cell: number, tier: number): ItemView {
    const root = new Container();
    const shadow = new Sprite(this.s.tex('shadow'));
    shadow.anchor.set(0.5);
    const body = new Sprite(this.s.tex(itemKey(tier)));
    body.anchor.set(0.5, 0.92);
    root.addChild(shadow, body);
    const view: ItemView = { root, shadow, body, tier };
    const c = this.cellCenter(cell);
    root.position.set(c.x, c.y);
    this.sizeItem(view);
    this.s.layers.board.addChild(root);
    this.items.set(cell, view);
    return view;
  }

  private destroyItem(view: ItemView): void {
    this.s.tweens.cancel(view.move);
    this.s.tweens.cancel(view.pop);
    view.root.destroy({ children: true });
  }

  private rebuild(): void {
    this.cancelDrag();
    for (const view of this.items.values()) this.destroyItem(view);
    this.items.clear();
    this.s.game.state.cells.forEach((tier, cell) => {
      if (tier > 0) this.createItem(cell, tier);
    });
    this.layout();
  }

  // ----------------------------------------------------------------- animation

  /** Stretch tall, then settle with the selected easing (overshoot gives the squash). */
  private popItem(view: ItemView, strength = 1): void {
    this.s.tweens.cancel(view.pop);
    if (!this.s.juice.layers.squashStretch) {
      this.setScale(view, 1, 1);
      return;
    }
    const ease = Easings[this.s.juice.easing];
    view.pop = this.s.tweens.add({
      dur: 420,
      update: (t) => {
        const k = ease(t);
        this.setScale(view, lerp(1 - 0.32 * strength, 1, k), lerp(1 + 0.42 * strength, 1, k));
      },
    });
  }

  /** Squash wide on landing, then settle. */
  private landItem(view: ItemView, strength = 1): void {
    this.s.tweens.cancel(view.pop);
    if (!this.s.juice.layers.squashStretch) {
      this.setScale(view, 1, 1);
      return;
    }
    const ease = Easings[this.s.juice.easing];
    view.pop = this.s.tweens.add({
      dur: 340,
      update: (t) => {
        const k = ease(t);
        this.setScale(view, lerp(1 + 0.26 * strength, 1, k), lerp(1 - 0.26 * strength, 1, k));
      },
    });
  }

  private slideTo(view: ItemView, cell: number, then?: () => void): void {
    this.s.tweens.cancel(view.move);
    const c = this.cellCenter(cell);
    const x0 = view.root.x;
    const y0 = view.root.y;
    const juicy = this.s.juice.layers.squashStretch;
    view.root.rotation = 0;
    view.move = this.s.tweens.add({
      dur: juicy ? 150 : 60,
      ease: juicy ? cubicOut : undefined,
      update: (k) => view.root.position.set(lerp(x0, c.x, k), lerp(y0, c.y, k)),
      done: then,
    });
  }

  private sparks(x: number, y: number, tier: number, scale = 1): void {
    const j = this.s.juice;
    if (!j.layers.particles) return;
    const size = this.s.layout.cell;
    const count = Math.round(clamp(j.particleCount * 0.35, 4, 40) * scale);
    this.s.particles.burst({
      x, y, count, tex: this.s.tex('sparkle'), layer: 1,
      speedMin: j.particleSpeed * 0.25, speedMax: j.particleSpeed * 0.6,
      drag: 4, lifeMin: j.lifetime * 0.3, lifeMax: j.lifetime * 0.6,
      sizeMin: size * 0.2, sizeMax: size * 0.42, endScale: 0, spin: 4,
      tints: [TIER_COLORS[tier], 0xffffff, TIER_COLORS[tier]],
    });
    this.s.particles.burst({
      x, y, count: 1, tex: this.s.tex('ring'), layer: 1, speedMin: 0, speedMax: 0,
      lifeMin: 0.32, lifeMax: 0.32, sizeMin: size * 0.5, sizeMax: size * 0.5, endScale: 3.2,
      tints: [TIER_COLORS[tier]],
    });
  }

  private floatText(x: number, y: number, label: string): void {
    const text = new Text({
      text: label,
      style: {
        fontFamily: FONT, fontWeight: '800', fontSize: Math.round(this.s.layout.cell * 0.34),
        fill: PAL.gold, stroke: { color: PAL.outline, width: 5, join: 'round' },
      },
    });
    text.anchor.set(0.5);
    text.position.set(x, y);
    this.s.layers.drag.addChild(text);
    this.s.tweens.add({
      dur: 700,
      ease: cubicOut,
      update: (k) => {
        text.y = y - k * this.s.layout.cell * 0.7;
        text.alpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        text.scale.set(0.6 + 0.4 * Math.min(1, k * 4));
      },
      done: () => text.destroy(),
    });
  }

  // -------------------------------------------------------------------- events

  private onSpawned(e: GameEvents['spawned']): void {
    const view = this.createItem(e.cell, e.tier);
    const to = this.cellCenter(e.cell);
    const gen = this.s.layout.gen;
    const from = { x: gen.x + gen.w / 2, y: gen.y + gen.h * 0.3 };
    const juicy = this.s.juice.layers.squashStretch;
    this.s.sfx.spawn();
    if (!juicy) return;
    // Hop out of the pot along an arc and land with a squash.
    const hop = this.s.layout.cell * 1.1;
    view.root.position.set(from.x, from.y);
    view.move = this.s.tweens.add({
      dur: 300,
      update: (k) => {
        view.root.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * hop);
        const sc = lerp(0.35, 1, k);
        this.setScale(view, sc, sc);
      },
      done: () => {
        this.landItem(view);
        this.sparks(to.x, to.y + this.itemSize * 0.3, e.tier, 0.35);
      },
    });
  }

  private onMoved(e: GameEvents['moved']): void {
    const view = this.items.get(e.from);
    if (!view) return;
    this.items.delete(e.from);
    this.items.set(e.to, view);
    this.s.sfx.drop();
    this.slideTo(view, e.to, () => this.landItem(view, 0.7));
  }

  private onSwapped(e: GameEvents['swapped']): void {
    const va = this.items.get(e.a);
    const vb = this.items.get(e.b);
    if (!va || !vb) return;
    this.items.set(e.a, vb);
    this.items.set(e.b, va);
    this.s.sfx.drop();
    this.slideTo(va, e.b, () => this.landItem(va, 0.7));
    this.slideTo(vb, e.a, () => this.landItem(vb, 0.5));
  }

  private onMerged(e: GameEvents['merged']): void {
    const from = this.items.get(e.from);
    const target = this.items.get(e.to);
    if (!from || !target) return;
    this.items.delete(e.from);
    const j = this.s.juice;
    const c = this.cellCenter(e.to);

    // The dragged item is sucked into the target, then removed.
    const x0 = from.root.x;
    const y0 = from.root.y;
    this.s.tweens.cancel(from.move);
    this.s.tweens.add({
      dur: j.layers.squashStretch ? 90 : 1,
      ease: quadIn,
      update: (k) => {
        from.root.position.set(lerp(x0, c.x, k), lerp(y0, c.y, k));
        from.root.alpha = 1 - k * 0.6;
      },
      done: () => this.destroyItem(from),
    });

    target.tier = e.tier;
    target.body.texture = this.s.tex(itemKey(e.tier));
    this.sizeItem(target);
    const big = e.tier >= 4 ? 1.25 : 1;
    this.popItem(target, big);
    this.sparks(c.x, c.y, e.tier, big);
    if (j.layers.screenShake) this.s.shake.add(j.shakeAmp * 0.22 * big * (1 + Math.min(e.combo - 1, 5) * 0.12));
    if (e.tier >= 3) this.s.hitStop(j.hitStopMs * 0.4);
    this.s.sfx.merge(e.tier, e.combo);
    if (e.combo >= 2 && j.layers.squashStretch) this.floatText(c.x, c.y - this.s.layout.cell * 0.4, `Combo x${e.combo}`);
    if (e.tier === MAX_TIER) this.floatText(c.x, c.y - this.s.layout.cell * 0.4, 'Max tier!');
  }

  private onDelivered(e: GameEvents['orderDelivered']): void {
    const card = this.s.layout.orders[e.slot];
    const tx = card.x + card.w / 2;
    const ty = card.y + card.h / 2;
    this.s.sfx.deliver();
    e.cells.forEach((cell, i) => {
      const view = this.items.get(cell);
      if (!view) return;
      this.items.delete(cell);
      this.s.layers.drag.addChild(view.root);
      const x0 = view.root.x;
      const y0 = view.root.y;
      this.s.tweens.cancel(view.move);
      this.s.tweens.add({
        dur: this.s.juice.layers.squashStretch ? 340 : 80,
        delay: i * 70,
        ease: cubicIn,
        update: (k) => {
          view.root.position.set(lerp(x0, tx, k), lerp(y0, ty, k) - Math.sin(k * Math.PI) * 30);
          const sc = lerp(1, 0.35, k);
          this.setScale(view, sc, sc);
        },
        done: () => {
          this.sparks(tx, ty, view.tier, 0.5);
          this.destroyItem(view);
        },
      });
    });
  }

  /** Called by the reward sequence when the bonus item reaches its cell. */
  revealBonus(cell: number): void {
    const view = this.items.get(cell);
    if (!view) return;
    view.root.visible = true;
    this.landItem(view, 1.2);
    const c = this.cellCenter(cell);
    this.sparks(c.x, c.y, view.tier, 1);
    this.s.sfx.land();
  }

  // --------------------------------------------------------------------- input

  pointerDown(x: number, y: number): boolean {
    this.idleMs = 0;
    const cell = this.cellAt(x, y);
    if (cell < 0) return false;
    const view = this.items.get(cell);
    if (!view || !view.root.visible) return true;
    this.s.tweens.cancel(view.move);
    this.s.tweens.cancel(view.pop);
    this.drag = { view, from: cell, lastX: x, tilt: 0 };
    this.s.layers.drag.addChild(view.root);
    this.s.sfx.pick();
    const lift = this.s.juice.layers.squashStretch;
    this.setScale(view, lift ? 1.16 : 1, lift ? 1.16 : 1);
    view.shadow.alpha = 0.5;
    this.pointerMove(x, y);
    return true;
  }

  pointerMove(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    this.idleMs = 0;
    const lift = this.s.juice.layers.squashStretch ? this.s.layout.cell * 0.18 : 0;
    d.view.root.position.set(x, y - lift);
    if (this.s.juice.layers.squashStretch) {
      // Lean into the motion, like something with weight being carried.
      d.tilt = lerp(d.tilt, clamp((x - d.lastX) * 0.035, -0.35, 0.35), 0.35);
      d.view.root.rotation = d.tilt;
    }
    d.lastX = x;
    this.setHover(this.cellAt(x, y));
  }

  pointerUp(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.setHover(-1);
    d.view.shadow.alpha = 1;
    d.view.root.rotation = 0;
    this.s.layers.board.addChild(d.view.root);
    const to = this.cellAt(x, y);
    if (to < 0 || to === d.from) {
      this.slideTo(d.view, d.from, () => this.landItem(d.view, 0.5));
      return;
    }
    this.s.game.move(d.from, to);
  }

  cancelDrag(): void {
    const d = this.drag;
    if (!d) return;
    const { x, y } = this.cellCenter(d.from);
    this.pointerUp(x, y);
  }

  private setHover(cell: number): void {
    if (cell === this.hoverCell) return;
    const restore = (i: number) => {
      if (i >= 0) this.tiles[i].tint = (i + Math.floor(i / COLS)) % 2 === 0 ? TILE_A : TILE_B;
    };
    restore(this.hoverCell);
    this.hoverCell = cell;
    if (cell >= 0) this.tiles[cell].tint = TILE_HOVER;
  }

  /** Idle hint: after a few quiet seconds a mergeable pair does a little hop. */
  update(dtMs: number): void {
    if (this.drag) return;
    this.idleMs += dtMs;
    if (this.idleMs < 4500) return;
    this.idleMs = 0;
    if (!this.s.juice.layers.squashStretch) return;
    const seen = new Map<number, ItemView>();
    for (const view of this.items.values()) {
      if (view.tier >= MAX_TIER || !view.root.visible) continue;
      const other = seen.get(view.tier);
      if (other) {
        this.popItem(view, 0.45);
        this.popItem(other, 0.45);
        return;
      }
      seen.set(view.tier, view);
    }
  }
}
