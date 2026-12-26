/**
 * HUD: wallet counter, energy, the two order cards and the generator pot.
 * Drawn in the canvas (not DOM) so coins can fly "into" the wallet and the
 * wallet can react with the same tween and shake systems as everything else.
 */
import { BitmapFontManager, BitmapText, Container, Graphics, Sprite, Text } from 'pixi.js';
import { cubicOut, Easings, lerp } from '../core/easing';
import { ENERGY_MAX, ENERGY_REGEN_SEC, type Order } from '../core/game';
import type { Rect } from '../core/layout';
import { itemKey } from './art';
import type { StageCtx } from './context';
import { FONT, hex, PAL } from './palette';

const OUT = hex(PAL.outline);

function label(size: number, fill: string = PAL.white): Text {
  const t = new Text({
    text: '',
    style: { fontFamily: FONT, fontWeight: '800', fontSize: size, fill, stroke: { color: PAL.outline, width: 4, join: 'round' } },
  });
  t.anchor.set(0, 0.5);
  return t;
}

function panel(g: Graphics, w: number, h: number, r: number, fill: number, stroke: number = OUT): void {
  g.clear();
  // Force these small shapes into the sprite batch (default is a separate draw call each).
  g.context.batchMode = 'batch';
  // Soft drop shadow, then the panel with the family outline.
  g.roundRect(0, 4, w, h, r).fill({ color: 0x150c24, alpha: 0.35 });
  g.roundRect(0, 0, w, h, r).fill(fill).stroke({ color: stroke, width: 3 });
}

/**
 * Numbers that change every frame (the wallet while coins land) use a bitmap font:
 * glyphs are rasterized once into a small atlas, and a new value only moves quads.
 * A canvas Text would re-rasterize and re-upload its texture on every change.
 */
const DIGITS = 'JuiceDigits';
let digitsInstalled = false;
function counter(): BitmapText {
  if (!digitsInstalled) {
    digitsInstalled = true;
    BitmapFontManager.install({
      name: DIGITS,
      chars: '0123456789,/+',
      resolution: 2,
      style: { fontFamily: FONT, fontWeight: '800', fontSize: 48, fill: PAL.white, stroke: { color: PAL.outline, width: 8, join: 'round' } },
    });
  }
  const t = new BitmapText({ text: '0', style: { fontFamily: DIGITS, fontSize: 24 } });
  t.anchor.set(0, 0.5);
  return t;
}

interface OrderCard {
  root: Container;
  bg: Graphics;
  content: Container;
  ready: boolean;
  orderId: number;
  rect: Rect;
}

export class Hud {
  /** The number on screen. Lags the real balance while coins are still flying. */
  coinsShown = 0;
  private wallet = new Container();
  private walletBg = new Graphics();
  private walletCoin: Sprite;
  private walletText = counter();
  private walletPunch = 0;
  private energy = new Container();
  private energyBg = new Graphics();
  private energyBolt: Sprite;
  private energyText = counter();
  private energyBar: Sprite;
  private energyBarBg: Sprite;
  private cards: OrderCard[] = [];
  private gen = new Container();
  private genPot: Sprite;
  private genBadge = new Container();
  private genBadgeBg = new Graphics();
  private genBolt: Sprite;
  private genText = label(16);
  private genSquash = 0;
  private time = 0;
  private lastCoinText = -1;

  constructor(private s: StageCtx) {
    const hud = s.layers.hud;
    this.walletCoin = new Sprite(s.tex('coin'));
    this.walletCoin.anchor.set(0.5);
    this.wallet.addChild(this.walletBg, this.walletCoin, this.walletText);
    // The wallet lives on the top layer so it stays lit during the reward moment.
    s.layers.top.addChild(this.wallet);

    this.energyBolt = new Sprite(s.tex('bolt'));
    this.energyBolt.anchor.set(0.5);
    this.energyBarBg = new Sprite(s.tex('white'));
    this.energyBarBg.tint = 0x2a1b3d;
    this.energyBar = new Sprite(s.tex('white'));
    this.energyBar.tint = hex(PAL.sky);
    this.energy.addChild(this.energyBg, this.energyBarBg, this.energyBar, this.energyBolt, this.energyText);
    hud.addChild(this.energy);

    for (let i = 0; i < 2; i++) {
      const root = new Container();
      const bg = new Graphics();
      const content = new Container();
      root.addChild(bg, content);
      hud.addChild(root);
      this.cards.push({ root, bg, content, ready: false, orderId: -1, rect: { x: 0, y: 0, w: 1, h: 1 } });
    }

    this.genPot = new Sprite(s.tex('pot'));
    this.genPot.anchor.set(0.5, 0.92);
    this.genBolt = new Sprite(s.tex('bolt'));
    this.genBolt.anchor.set(0.5);
    this.genText.text = '1';
    this.genBadge.addChild(this.genBadgeBg, this.genBolt, this.genText);
    this.gen.addChild(this.genPot, this.genBadge);
    hud.addChild(this.gen);

    const bus = s.game.bus;
    const refresh = () => this.refreshOrders();
    bus.on('reset', () => {
      this.coinsShown = s.game.state.coins;
      this.refreshOrders(true);
    });
    bus.on('ordersChanged', () => this.refreshOrders(true));
    for (const type of ['spawned', 'merged', 'chestOpened'] as const) bus.on(type, refresh);
    bus.on('orderDelivered', (e) => this.popCard(e.slot));
    bus.on('rejected', (e) => {
      if (e.reason === 'noEnergy' || e.reason === 'boardFull') {
        this.s.sfx.reject();
        this.genSquash = -1;
      }
    });
    this.coinsShown = s.game.state.coins;
  }

  // -------------------------------------------------------------------- layout

  layout(): void {
    const l = this.s.layout;

    // Wallet
    const w = l.wallet;
    this.wallet.position.set(w.x + w.w / 2, w.y + w.h / 2);
    this.walletBg.position.set(-w.w / 2, -w.h / 2);
    panel(this.walletBg, w.w, w.h, w.h / 2, hex(PAL.panel));
    this.walletCoin.width = this.walletCoin.height = w.h * 1.05;
    this.walletCoin.position.set(-w.w / 2 + w.h * 0.5, 0);
    this.walletText.style.fontSize = Math.round(w.h * 0.5);
    this.walletText.position.set(-w.w / 2 + w.h * 1.1, 0);

    // Energy
    const e = l.energy;
    this.energy.position.set(e.x, e.y);
    panel(this.energyBg, e.w, e.h, e.h / 2, hex(PAL.panel));
    this.energyBolt.width = this.energyBolt.height = e.h * 1.0;
    this.energyBolt.position.set(e.h * 0.5, e.h / 2);
    this.energyText.style.fontSize = Math.round(e.h * 0.46);
    this.energyText.position.set(e.h * 1.05, e.h * 0.42);
    const barX = e.h * 1.05;
    const barW = e.w - barX - e.h * 0.5;
    this.energyBarBg.position.set(barX, e.h * 0.74);
    this.energyBarBg.width = barW;
    this.energyBarBg.height = Math.max(3, e.h * 0.1);
    this.energyBar.position.copyFrom(this.energyBarBg.position);
    this.energyBar.height = this.energyBarBg.height;

    // Generator
    const g = l.gen;
    this.gen.position.set(g.x + g.w / 2, g.y + g.h);
    this.genPot.width = this.genPot.height = g.h * 1.08;
    this.genPot.y = -g.h * 0.02;
    const bh = Math.max(20, g.h * 0.26);
    const bw = bh * 2.1;
    panel(this.genBadgeBg, bw, bh, bh / 2, hex(PAL.panelLight));
    this.genBadge.position.set(g.w * 0.22, -bh * 1.05);
    this.genBolt.width = this.genBolt.height = bh * 0.95;
    this.genBolt.position.set(bh * 0.55, bh / 2);
    this.genText.style.fontSize = Math.round(bh * 0.62);
    this.genText.position.set(bh * 1.05, bh / 2);

    this.cards.forEach((card, i) => (card.rect = l.orders[i]));
    this.refreshOrders(true);
    this.lastCoinText = -1;
  }

  /** Canvas position of the wallet coin icon, the target coins fly to. */
  walletTarget = (): { x: number; y: number } => {
    const w = this.s.layout.wallet;
    return { x: w.x + w.h * 0.5, y: w.y + w.h / 2 };
  };

  // -------------------------------------------------------------------- orders

  private needStatus(order: Order): boolean[] {
    const used = new Set<number>();
    return order.needs.map((tier) => {
      const cell = this.s.game.state.cells.findIndex((t, i) => t === tier && !used.has(i));
      if (cell < 0) return false;
      used.add(cell);
      return true;
    });
  }

  private refreshOrders(force = false): void {
    const orders = this.s.game.state.orders;
    this.cards.forEach((card, i) => {
      const order = orders[i];
      if (!order) return;
      const have = this.needStatus(order);
      const ready = have.every(Boolean);
      const key = have.join();
      const prev = (card.content as Container & { _key?: string })._key;
      if (!force && card.orderId === order.id && prev === key) return;
      card.orderId = order.id;
      card.ready = ready;
      this.drawCard(card, order, have);
      (card.content as Container & { _key?: string })._key = key;
    });
  }

  private drawCard(card: OrderCard, order: Order, have: boolean[]): void {
    const { rect, content, bg, root } = card;
    const ready = have.every(Boolean);
    root.position.set(rect.x + rect.w / 2, rect.y + rect.h / 2);
    bg.position.set(-rect.w / 2, -rect.h / 2);
    panel(bg, rect.w, rect.h, Math.min(20, rect.h * 0.28), hex(ready ? '#6b5330' : PAL.panel), ready ? hex(PAL.gold) : OUT);
    for (const child of content.removeChildren()) child.destroy();

    const icon = Math.min(rect.h * 0.66, (rect.w * 0.42) / order.needs.length);
    let x = -rect.w / 2 + rect.w * 0.05 + icon / 2;
    order.needs.forEach((tier, i) => {
      const item = new Sprite(this.s.tex(itemKey(tier)));
      item.anchor.set(0.5);
      item.width = item.height = icon;
      item.position.set(x, 0);
      item.alpha = have[i] ? 1 : 0.8;
      content.addChild(item);
      if (have[i]) {
        const check = new Sprite(this.s.tex('check'));
        check.anchor.set(0.5);
        check.width = check.height = icon * 0.42;
        check.position.set(x + icon * 0.3, icon * 0.3);
        content.addChild(check);
      }
      x += icon * 0.95;
    });

    // Reward preview: a small chest on the right.
    const cw = Math.min(rect.h * 0.8, rect.w * 0.3);
    const u = cw / 200;
    const cx = rect.w / 2 - cw * 0.5 - rect.w * 0.05;
    const base = new Sprite(this.s.tex('chestBase'));
    base.anchor.set(0.5);
    base.scale.set(cw / 400);
    base.position.set(cx, 12 * u);
    const lid = new Sprite(this.s.tex('chestLid'));
    lid.anchor.set(0.5);
    lid.scale.set(cw / 400);
    lid.position.set(cx, -34 * u);
    content.addChild(base, lid);

    const arrow = label(Math.round(Math.min(rect.h * 0.26, rect.w * 0.11)), ready ? PAL.gold : '#b9a8e0');
    arrow.text = ready ? 'Tap!' : '>';
    arrow.anchor.set(0.5);
    arrow.position.set((x - icon / 2 + cx - cw / 2) / 2, 0);
    content.addChild(arrow);
  }

  private popCard(slot: number): void {
    const card = this.cards[slot];
    if (!this.s.juice.layers.squashStretch) return;
    const ease = Easings[this.s.juice.easing];
    this.s.tweens.add({
      dur: 380,
      delay: 300,
      update: (t) => {
        const k = ease(t);
        card.root.scale.set(lerp(1.18, 1, k), lerp(0.84, 1, k));
      },
    });
  }

  wiggleCard(slot: number): void {
    const card = this.cards[slot];
    this.s.sfx.reject();
    this.s.tweens.add({
      dur: 260,
      update: (k) => (card.root.rotation = Math.sin(k * Math.PI * 4) * 0.035 * (1 - k)),
    });
  }

  // --------------------------------------------------------------------- input

  hit(x: number, y: number): { kind: 'gen' } | { kind: 'order'; slot: number } | null {
    const inside = (r: Rect, pad = 0) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
    if (inside(this.s.layout.gen, 10)) return { kind: 'gen' };
    for (let i = 0; i < this.cards.length; i++) if (inside(this.cards[i].rect)) return { kind: 'order', slot: i };
    return null;
  }

  orderAt(slot: number): { id: number; ready: boolean } {
    return { id: this.cards[slot].orderId, ready: this.cards[slot].ready };
  }

  pressGen(): void {
    this.genSquash = 1;
  }

  // -------------------------------------------------------------------- wallet

  punchWallet(): void {
    if (this.s.juice.layers.squashStretch) this.walletPunch = 1;
  }

  // -------------------------------------------------------------------- update

  update(dtMs: number): void {
    this.time += dtMs;
    const st = this.s.game.state;
    const juicy = this.s.juice.layers.squashStretch;

    const coins = Math.round(this.coinsShown);
    if (coins !== this.lastCoinText) {
      this.lastCoinText = coins;
      this.walletText.text = coins.toLocaleString('en-US');
    }
    this.walletPunch = Math.max(0, this.walletPunch - dtMs / 160);
    // Punch the coin icon and the number, not the pill, so nothing leaves the screen.
    const wp = cubicOut(this.walletPunch);
    const coinSize = this.s.layout.wallet.h * 1.05;
    this.walletCoin.width = this.walletCoin.height = coinSize * (1 + 0.35 * wp);
    this.walletText.scale.set(1 + 0.14 * wp);

    const energyLabel = `${st.energy}/${ENERGY_MAX}`;
    if (this.energyText.text !== energyLabel) this.energyText.text = energyLabel;
    const frac = st.energy >= ENERGY_MAX ? 1 : st.energyTimer / ENERGY_REGEN_SEC;
    this.energyBar.width = Math.max(0.001, this.energyBarBg.width * frac);

    // Generator: press squash, "no" shake, and a slow idle breath.
    const empty = st.energy < 1;
    this.genPot.tint = empty ? 0x8f86a8 : 0xffffff;
    this.genBadge.alpha = empty ? 0.6 : 1;
    let sx = 1;
    let sy = 1;
    if (juicy) {
      const breath = Math.sin(this.time / 420) * 0.02;
      sx = 1 - breath;
      sy = 1 + breath;
    }
    if (this.genSquash > 0) {
      this.genSquash = Math.max(0, this.genSquash - dtMs / 220);
      if (juicy) {
        const k = Math.sin(this.genSquash * Math.PI);
        sx *= 1 + 0.16 * k;
        sy *= 1 - 0.2 * k;
      }
      this.gen.rotation = 0;
    } else if (this.genSquash < 0) {
      this.genSquash = Math.min(0, this.genSquash + dtMs / 260);
      this.gen.rotation = Math.sin(this.genSquash * Math.PI * 4) * 0.06;
    } else {
      this.gen.rotation = 0;
    }
    this.gen.scale.set(sx, sy);

    // Ready orders pulse so the next action is obvious.
    for (const card of this.cards) {
      if (card.ready && juicy) {
        const p = 1 + Math.sin(this.time / 160) * 0.025;
        card.content.scale.set(p);
      } else {
        card.content.scale.set(1);
      }
    }
  }
}
