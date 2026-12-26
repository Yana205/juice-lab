/**
 * The reward moment: a chest the player taps, then a layered sequence of
 * anticipation, pop, coin burst, god rays, item dissolve and hand-off to the board.
 *
 * Timing comes from core/timeline.ts (data). This file only says what each cue
 * looks like. Every layer checks its juice toggle, so with the Flat preset the same
 * code path runs with nothing but the state change, which is the "before" picture.
 */
import { Container, Sprite, Text } from 'pixi.js';
import { backIn, cubicInOut, cubicOut, Easings, lerp, sineInOut } from '../core/easing';
import type { GameEvents } from '../core/game';
import { hexToRgb } from '../core/juice';
import { buildRewardTimeline, type RewardTimeline } from '../core/timeline';
import { itemKey } from './art';
import type { BoardView } from './board';
import type { StageCtx } from './context';
import { createDissolve, createRays } from './effects';
import type { Hud } from './hud';
import { FONT, hex, PAL } from './palette';

type State = 'idle' | 'enter' | 'waiting' | 'playing' | 'hold' | 'outro';

const CONFETTI = [PAL.coral, PAL.pink, PAL.mint, PAL.sky, PAL.lavender, PAL.gold].map(hex);

export class RewardMoment {
  state: State = 'idle';
  /** Open the next chest without waiting for a tap (used by the Replay button). */
  autoOpen = false;
  onDone: (() => void) | null = null;

  private dim: Sprite;
  private flash: Sprite;
  private root = new Container();
  private chest = new Container();
  private shadow: Sprite;
  private back: Sprite;
  private base: Sprite;
  private lid: Sprite;
  private rays = createRays();
  private dissolve: ReturnType<typeof createDissolve>;
  private label: Text;
  private cues: { t: number; fn: () => void }[] = [];
  private clock = 0;
  private timeline: RewardTimeline | null = null;
  private event: GameEvents['chestOpened'] | null = null;
  private arrived = 0;
  private coinTotal = 0;
  private coinsStart = 0;
  private wobblePhase = 0;
  private nextRattle = 0;
  private time = 0;
  /** One art unit of the chest (it is drawn 200 units wide) in pixels. */
  private u = 1;

  constructor(
    private s: StageCtx,
    private hud: Hud,
    private board: BoardView,
  ) {
    const overlay = s.layers.overlay;
    this.dim = new Sprite(s.tex('white'));
    this.dim.tint = 0x140b22;
    this.dim.alpha = 0;
    this.flash = new Sprite(s.tex('white'));
    this.flash.alpha = 0;

    this.shadow = new Sprite(s.tex('shadow'));
    this.back = new Sprite(s.tex('chestBack'));
    this.base = new Sprite(s.tex('chestBase'));
    this.lid = new Sprite(s.tex('chestLid'));
    this.shadow.anchor.set(0.5);
    this.back.anchor.set(0.5);
    this.base.anchor.set(0.5);
    this.lid.anchor.set(0.5, 100 / 140);
    this.dissolve = createDissolve(s.atlasSource);
    this.dissolve.mesh.visible = false;
    this.chest.addChild(this.shadow, this.back, this.dissolve.mesh, this.base, this.lid);

    this.label = new Text({
      text: '',
      style: { fontFamily: FONT, fontWeight: '800', fontSize: 26, fill: PAL.white, stroke: { color: PAL.outline, width: 5, join: 'round' } },
    });
    this.label.anchor.set(0.5);

    this.root.addChild(this.rays.mesh, this.chest, this.label);
    this.root.visible = false;
    overlay.addChild(this.dim, this.root, this.flash);

    s.game.bus.on('chestOpened', (e) => this.play(e));
    s.game.bus.on('reset', () => this.abort());
  }

  /**
   * Draw the shader quads once, invisibly, at load. Shader programs compile on first
   * use, and without this the first chest open paid for it with one long frame.
   */
  prewarm(on: boolean): void {
    this.root.visible = on;
    this.dissolve.mesh.visible = on;
    this.dissolve.uniforms.uProgress = 0;
    this.rays.uniforms.uAlpha = 0;
    this.rays.mesh.visible = on;
    this.label.text = on ? 'Tap to open' : '';
    this.label.alpha = on ? 0.001 : 0;
  }

  get busy(): boolean {
    return this.state !== 'idle';
  }

  layout(): void {
    const l = this.s.layout;
    for (const cover of [this.dim, this.flash]) {
      cover.position.set(-60, -60);
      cover.width = l.w + 120;
      cover.height = l.h + 120;
    }
    this.root.position.set(l.center.x, l.center.y);
    const u = (this.u = l.chestW / 200);
    const sc = l.chestW / 400;
    for (const part of [this.back, this.base, this.lid]) part.scale.set(sc);
    this.shadow.width = l.chestW * 1.15;
    this.shadow.height = l.chestW * 1.0;
    this.shadow.y = 70 * u;
    this.back.y = -6 * u;
    this.base.y = 10 * u;
    // Pivot at the chest's feet so squash and stretch stay on the ground.
    this.chest.pivot.y = 74 * u;
    this.chest.y = 74 * u;
    this.rays.mesh.scale.set(Math.min(l.w, l.h) * 1.5);
    this.rays.mesh.y = -20 * u;
    this.label.style.fontSize = Math.round(Math.max(18, l.chestW * 0.11));
    this.label.y = 118 * u;
    if (this.state === 'idle' || this.state === 'waiting' || this.state === 'enter') this.closeLid();
  }

  private closeLid(): void {
    this.chest.setChildIndex(this.lid, this.chest.children.length - 1);
    this.lid.position.set(0, -6 * this.u);
    this.lid.rotation = 0;
    this.lid.alpha = 1;
    this.lid.visible = true;
    this.lid.scale.set(this.s.layout.chestW / 400);
  }

  // ------------------------------------------------------------------- present

  /** A chest was earned: bring it on screen and wait for the tap. */
  present(): void {
    if (this.state !== 'idle') return;
    const j = this.s.juice;
    this.state = 'enter';
    this.root.visible = true;
    this.root.alpha = 1;
    this.chest.scale.set(1);
    this.chest.rotation = 0;
    this.chest.alpha = 1;
    this.closeLid();
    this.dissolve.mesh.visible = false;
    this.rays.uniforms.uAlpha = 0;
    this.label.text = 'Tap to open';
    this.label.alpha = 0;
    this.s.tweens.add({ dur: 200, update: (k) => (this.dim.alpha = 0.74 * k) });
    const rest = 74 * this.u;
    const ready = () => {
      this.state = 'waiting';
      this.label.alpha = 1;
      if (this.autoOpen) {
        this.autoOpen = false;
        this.s.tweens.wait(150, () => this.tap());
      }
    };
    if (j.layers.squashStretch) {
      const from = -this.s.layout.h * 0.7;
      this.s.tweens.add({
        dur: 520,
        ease: Easings.bounceOut,
        update: (k) => (this.chest.y = lerp(from, rest, k)),
        done: ready,
      });
    } else {
      this.chest.y = rest;
      this.s.tweens.wait(120, ready);
    }
  }

  /** Returns true when the tap was used. */
  tap(): boolean {
    if (this.state === 'waiting') {
      this.s.game.openChest();
      return true;
    }
    if (this.state === 'hold') {
      // Impatient player: skip the rest of the hold.
      const outro = this.timeline?.get('outro');
      if (outro) this.clock = Math.max(this.clock, outro.start);
      return true;
    }
    return this.busy;
  }

  // ---------------------------------------------------------------------- play

  private play(e: GameEvents['chestOpened']): void {
    const j = this.s.juice;
    const tl = (this.timeline = buildRewardTimeline(j));
    this.event = e;
    this.state = 'playing';
    this.clock = 0;
    this.arrived = 0;
    this.coinTotal = 0;
    this.wobblePhase = 0;
    this.nextRattle = 0;
    this.coinsStart = this.s.game.state.coins - e.coinsGained;
    this.hud.coinsShown = this.coinsStart;
    this.root.visible = true;
    this.dim.alpha = 0.74;
    this.label.alpha = 0;

    const at = (t: number, fn: () => void) => this.cues.push({ t, fn });
    this.cues.length = 0;
    const crouch = tl.get('crouch');
    if (crouch) {
      at(crouch.start, () => {
        this.chest.rotation = 0;
        if (!j.layers.squashStretch) return;
        this.s.tweens.add({
          dur: crouch.dur,
          ease: cubicOut,
          update: (k) => this.chest.scale.set(lerp(1, 1.16, k), lerp(1, 0.8, k)),
        });
      });
    }
    const pop = tl.get('pop')!;
    at(pop.start, () => this.doPop());
    const counter = tl.get('counter');
    if (!tl.get('coinFly')) {
      if (counter) {
        at(counter.start, () =>
          this.s.tweens.add({
            dur: counter.dur,
            ease: cubicOut,
            update: (k) => (this.hud.coinsShown = this.coinsStart + e.coinsGained * k),
          }),
        );
      } else {
        at(pop.start, () => (this.hud.coinsShown = this.s.game.state.coins));
      }
    }
    const reveal = tl.get('reveal')!;
    at(reveal.start, () => this.doReveal(reveal.dur));
    at(tl.get('hold')!.start, () => (this.state = 'hold'));
    const outro = tl.get('outro')!;
    at(outro.start, () => this.doOutro(outro.dur));
    at(tl.total, () => this.finish());
    this.cues.sort((a, b) => a.t - b.t);
  }

  private doPop(): void {
    const j = this.s.juice;
    const L = j.layers;
    const u = this.u;
    const ease = Easings[j.easing];
    const sc = this.s.layout.chestW / 400;
    this.chest.rotation = 0;

    // The lid pops off: launched up, tumbling, then it falls away behind the chest.
    // That clears the space above the chest for the item reveal.
    this.chest.setChildIndex(this.lid, 1);
    if (L.squashStretch) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      this.s.tweens.add({
        dur: 720,
        update: (k) => {
          this.lid.x = dir * 70 * u * k;
          this.lid.y = -6 * u + (-330 * k + 520 * k * k) * u;
          this.lid.rotation = dir * 1.5 * k;
          this.lid.scale.set(sc * lerp(1, 0.8, k));
          this.lid.alpha = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
        },
        done: () => (this.lid.visible = false),
      });
    } else {
      this.lid.visible = false;
    }
    if (L.squashStretch) {
      this.s.tweens.add({
        dur: 460,
        update: (t) => {
          const k = ease(t);
          this.chest.scale.set(lerp(0.84, 1, k), lerp(1.26, 1, k));
        },
      });
    } else {
      this.chest.scale.set(1);
    }

    // Impact: all on the same frame.
    this.s.hitStop(j.hitStopMs);
    if (L.screenShake) this.s.shake.add(j.shakeAmp);
    if (L.flash) {
      this.flash.alpha = 0.7;
      this.s.tweens.add({ dur: 160, ease: cubicOut, update: (k) => (this.flash.alpha = 0.7 * (1 - k)) });
    }
    if (L.glowRays) {
      const size = Math.min(this.s.layout.w, this.s.layout.h) * 1.5;
      this.s.tweens.add({
        dur: 320,
        update: (k) => {
          this.rays.uniforms.uAlpha = k;
          this.rays.mesh.scale.set(size * lerp(0.45, 1, Easings.backOut(k)));
        },
      });
    }
    this.s.sfx.chestOpen();

    const e = this.event!;
    this.label.text = e.bonusCell >= 0 ? `+${e.coinsGained} coins` : `Board full: +${e.coinsGained} coins`;
    this.s.tweens.add({ dur: 200, delay: 200, update: (k) => (this.label.alpha = k) });

    if (!L.particles || j.particleCount <= 0) return;
    const x = this.root.x;
    const y = this.root.y - 14 * u;
    const w = this.s.layout.chestW;
    const fly = this.timeline!.get('coinFly');
    this.coinTotal = j.particleCount;
    this.s.particles.burst({
      x, y, count: j.particleCount, tex: this.s.tex('coin'), layer: 0,
      angleMin: -Math.PI / 2 - 0.95, angleMax: -Math.PI / 2 + 0.95,
      speedMin: j.particleSpeed * 0.5, speedMax: j.particleSpeed,
      gravity: j.gravity, drag: 0.8, radius: w * 0.2,
      lifeMin: j.lifetime * 0.8, lifeMax: j.lifetime * 1.2,
      sizeMin: w * 0.12, sizeMax: w * 0.17, endScale: 0.7, flip: true,
      homeAfter: fly ? 0.52 : undefined,
      homeDur: fly ? Math.max(0, fly.dur - 460) / 1000 : undefined,
      target: fly ? this.hud.walletTarget : undefined,
      onArrive: fly ? () => this.coinArrived() : undefined,
    });
    // Supporting cast: additive sparks and a little confetti.
    this.s.particles.burst({
      x, y, count: Math.round(j.particleCount * 0.6), tex: this.s.tex('sparkle'), layer: 1,
      speedMin: j.particleSpeed * 0.3, speedMax: j.particleSpeed * 1.1, drag: 2.6,
      lifeMin: j.lifetime * 0.4, lifeMax: j.lifetime * 0.9,
      sizeMin: w * 0.08, sizeMax: w * 0.2, endScale: 0, spin: 5,
      tints: [0xffffff, hex(PAL.gold), hex(j.dissolveEdgeColor)],
    });
    this.s.particles.burst({
      x, y, count: Math.round(j.particleCount * 0.4), tex: this.s.tex('confetti'), layer: 0,
      angleMin: -Math.PI / 2 - 1.2, angleMax: -Math.PI / 2 + 1.2,
      speedMin: j.particleSpeed * 0.6, speedMax: j.particleSpeed * 1.25,
      gravity: j.gravity * 0.55, drag: 1.4,
      lifeMin: j.lifetime * 0.9, lifeMax: j.lifetime * 1.5,
      sizeMin: w * 0.035, sizeMax: w * 0.06, spin: 12, flip: true, tints: CONFETTI,
    });
  }

  private coinArrived(): void {
    const e = this.event;
    if (!e) return;
    this.arrived++;
    const done = this.arrived >= this.coinTotal;
    const final = this.coinsStart + e.coinsGained;
    this.hud.coinsShown =
      done || !this.s.juice.layers.counterTick ? final : this.coinsStart + (e.coinsGained * this.arrived) / this.coinTotal;
    this.hud.punchWallet();
    this.s.sfx.coin(this.arrived);
  }

  private doReveal(dur: number): void {
    const j = this.s.juice;
    const e = this.event!;
    const u = this.u;
    const d = this.dissolve;
    const size = this.s.layout.chestW * 0.56;
    const ease = Easings[j.easing];
    d.setTexture(this.s.tex(itemKey(e.reward.bonusTier)));
    d.uniforms.uSeed = Math.random() * 50;
    d.uniforms.uAlpha = 1;
    d.mesh.visible = true;
    d.mesh.alpha = 1;
    const rise = (k: number) => {
      d.mesh.y = lerp(-6 * u, -112 * u, k);
    };
    if (j.layers.dissolve) {
      d.uniforms.uProgress = 0;
      this.s.sfx.shimmer();
      this.s.tweens.add({ dur, update: (k) => (d.uniforms.uProgress = k) });
      this.s.tweens.add({
        dur: dur * 0.8,
        update: (t) => {
          rise(cubicOut(t));
          d.mesh.scale.set(size * lerp(0.6, 1, j.layers.squashStretch ? ease(t) : t));
        },
      });
    } else {
      d.uniforms.uProgress = 1;
      d.mesh.scale.set(size);
      this.s.tweens.add({ dur, update: (k) => rise(k) });
    }
    if (j.layers.particles && j.particleCount > 0) {
      this.s.tweens.wait(dur * 0.85, () =>
        this.s.particles.burst({
          x: this.root.x, y: this.root.y - 112 * u, count: Math.round(Math.min(24, 6 + j.particleCount * 0.2)),
          tex: this.s.tex('sparkle'), layer: 1, radius: size * 0.3,
          speedMin: 40, speedMax: 220, drag: 3, lifeMin: 0.3, lifeMax: 0.7,
          sizeMin: size * 0.12, sizeMax: size * 0.3, endScale: 0, spin: 4,
          tints: [0xffffff, hex(j.dissolveEdgeColor)],
        }),
      );
    }
  }

  private doOutro(dur: number): void {
    const j = this.s.juice;
    const e = this.event!;
    const d = this.dissolve;
    this.state = 'outro';

    if (e.bonusCell >= 0) {
      // Swap the shader quad for a plain sprite on the top layer and fly it home.
      const fly = new Sprite(this.s.tex(itemKey(e.reward.bonusTier)));
      fly.anchor.set(0.5);
      const x0 = this.root.x;
      const y0 = this.root.y + d.mesh.y;
      const s0 = d.mesh.scale.x;
      const s1 = this.s.layout.cell * 0.94;
      const to = this.board.cellCenter(e.bonusCell);
      fly.position.set(x0, y0);
      fly.width = fly.height = s0;
      this.s.layers.top.addChild(fly);
      d.mesh.visible = false;
      const juicy = j.layers.squashStretch;
      this.s.tweens.add({
        dur: juicy ? dur * 0.8 : 80,
        ease: juicy ? cubicInOut : undefined,
        update: (k) => {
          fly.position.set(lerp(x0, to.x, k), lerp(y0, to.y, k) - (juicy ? Math.sin(k * Math.PI) * 40 : 0));
          fly.width = fly.height = lerp(s0, s1, k);
        },
        done: () => {
          fly.destroy();
          this.board.revealBonus(e.bonusCell);
        },
      });
    } else {
      this.s.tweens.add({ dur: dur * 0.6, update: (k) => (d.mesh.alpha = 1 - k) });
    }

    const a0 = this.rays.uniforms.uAlpha;
    const dim0 = this.dim.alpha;
    this.s.tweens.add({
      dur: dur * 0.9,
      delay: dur * 0.1,
      update: (k) => {
        this.rays.uniforms.uAlpha = a0 * (1 - k);
        this.dim.alpha = dim0 * (1 - k);
        this.label.alpha = 1 - k;
        if (j.layers.squashStretch) {
          const sc = 1 - backIn(k);
          this.chest.scale.set(Math.max(0, sc));
        } else if (k >= 1) {
          // No juice: the chest just goes away with the overlay.
          this.chest.alpha = 0;
        }
      },
    });
  }

  private finish(): void {
    this.hud.coinsShown = this.s.game.state.coins;
    this.reset();
    this.onDone?.();
  }

  private reset(): void {
    this.state = 'idle';
    this.root.visible = false;
    this.dim.alpha = 0;
    this.flash.alpha = 0;
    this.rays.uniforms.uAlpha = 0;
    this.dissolve.mesh.visible = false;
    this.chest.alpha = 1;
    this.cues.length = 0;
    this.event = null;
    this.timeline = null;
  }

  /** New game or loaded save while a chest was on screen. */
  private abort(): void {
    this.autoOpen = false;
    this.reset();
  }

  // -------------------------------------------------------------------- update

  update(dtMs: number): void {
    if (this.state === 'idle') return;
    const j = this.s.juice;
    this.time += dtMs;

    // Shader dials are read every frame, so the sliders work while the chest is open.
    const r = this.rays.uniforms;
    r.uTime = this.time / 1000;
    r.uIntensity = j.glowIntensity;
    // An invisible quad still costs a draw call and full-screen overdraw: skip it.
    this.rays.mesh.visible = r.uAlpha > 0.002;
    const d = this.dissolve.uniforms;
    d.uEdgeWidth = j.dissolveEdgeWidth;
    const [cr, cg, cb] = hexToRgb(j.dissolveEdgeColor);
    d.uEdgeColor[0] = cr;
    d.uEdgeColor[1] = cg;
    d.uEdgeColor[2] = cb;

    if (this.state === 'waiting') {
      // Idle "tap me" hop.
      const juicy = j.layers.squashStretch;
      const beat = (this.time % 1100) / 1100;
      const hop = juicy && beat < 0.35 ? Math.sin((beat / 0.35) * Math.PI) : 0;
      this.chest.scale.set(1 - hop * 0.05, 1 + hop * 0.08);
      this.label.scale.set(1 + (juicy ? sineInOut((this.time % 800) / 800) * 0.06 : 0));
      return;
    }
    if (this.state === 'enter') return;

    this.clock += dtMs;
    const ant = this.timeline?.get('anticipation');
    if (ant && this.clock < ant.start + ant.dur) {
      // Rattle: frequency and amplitude both grow, so tension builds to the pop.
      const k = (this.clock - ant.start) / ant.dur;
      this.wobblePhase += dtMs * (0.025 + 0.05 * k);
      this.chest.rotation = Math.sin(this.wobblePhase) * 0.1 * k * k + Math.sin(this.wobblePhase * 2.3) * 0.02 * k;
      const grow = 1 + 0.05 * k;
      this.chest.scale.set(grow);
      if (this.clock >= this.nextRattle) {
        this.s.sfx.rattle(k);
        this.nextRattle = this.clock + lerp(120, 45, k);
      }
    }
    while (this.cues.length && this.cues[0].t <= this.clock) {
      const cue = this.cues.shift()!;
      cue.fn();
      if (!this.busy) return;
    }
  }
}
