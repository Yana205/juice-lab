/**
 * The stage owns the Pixi application and the frame loop, and wires the views
 * together. Frame anatomy:
 *
 *   real dt -> time scale and hit-stop -> game dt
 *     fixed 60 Hz steps: game.tick + particle simulation
 *     every frame:       tweens, reward sequence, HUD, interpolated particle draw
 *     real time:         screen shake (keeps moving during hit-stop)
 */
import {
  Application, Container, Graphics, Rectangle, Sprite, Texture, UPDATE_PRIORITY, type TextureSource, type WebGLRenderer,
} from 'pixi.js';
import { Sfx } from '../audio/sfx';
import { FixedStepper } from '../core/fixedStep';
import type { Game } from '../core/game';
import { PRESETS, type JuiceConfig } from '../core/juice';
import { computeLayout } from '../core/layout';
import { buildAtlas, type Atlas } from './art';
import { BoardView } from './board';
import type { StageCtx } from './context';
import { Hud } from './hud';
import { hex, PAL } from './palette';
import { PARTICLE_BUDGET, Particles } from './particles';
import { RewardMoment } from './reward';
import { Shake } from './shake';
import { Tweens } from './tween';

export interface PerfStats {
  fps: number;
  /** CPU time of update + render submit per frame, in ms (not GPU time). */
  frameMs: number;
  drawCalls: number;
  sprites: number;
  particles: number;
  particlePool: number;
  tweens: number;
}

export interface BenchResult {
  frames: number;
  avgFps: number;
  p95FrameMs: number;
  worstFrameMs: number;
  avgCpuMs: number;
  maxCpuMs: number;
  maxDrawCalls: number;
  maxParticles: number;
  maxSprites: number;
  viewport: string;
}

export interface StageOptions {
  host: HTMLElement;
  game: Game;
  juice: () => JuiceConfig;
  /** Set false to skip the load-time shader warm-up (to measure what it buys). */
  prewarm?: boolean;
  /** Called on the first user gesture (the playable uses it to start its timer). */
  onFirstInput?: () => void;
}

export class Stage {
  readonly app: Application;
  readonly atlas: Atlas;
  readonly board: BoardView;
  readonly hud: Hud;
  readonly reward: RewardMoment;
  readonly perf: PerfStats = { fps: 60, frameMs: 0, drawCalls: 0, sprites: 0, particles: 0, particlePool: 0, tweens: 0 };
  /** When true the Flat preset is used: the "before" picture. */
  bypass = false;
  /** Replay the reward moment forever, handy while dragging sliders. */
  loopReward = false;
  /** 'board' allows only drag and drop (the playable build scripts the rest), 'none' blocks all. */
  inputMode: 'full' | 'board' | 'none' = 'full';

  private ctx: StageCtx;
  private world = new Container();
  private bg: Sprite;
  private boardPanel = new Graphics();
  private stepper = new FixedStepper(1000 / 60, 5);
  private freezeMs = 0;
  private drawCounter = 0;
  private frameStart = 0;
  private frames = 0;
  private fpsClock = 0;
  private cpuSum = 0;
  private textures = new Map<string, Texture>();
  private gotInput = false;
  private bench: { intervals: number[]; cpu: number[]; drawCalls: number; particles: number; sprites: number } | null = null;

  static async create(opts: StageOptions): Promise<Stage> {
    const app = new Application();
    await app.init({
      preference: 'webgl',
      antialias: true,
      autoDensity: true,
      // Cap at 2x: a 3x phone would shade 2.25 times the pixels for little visible gain.
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      background: hex(PAL.bgBottom),
      resizeTo: opts.host,
      powerPreference: 'high-performance',
    });
    opts.host.appendChild(app.canvas);
    return new Stage(app, opts);
  }

  private constructor(
    app: Application,
    private opts: StageOptions,
  ) {
    this.app = app;
    this.atlas = buildAtlas();
    const source: TextureSource = Texture.from(this.atlas.canvas).source;
    for (const [name, r] of Object.entries(this.atlas.regions)) {
      this.textures.set(name, new Texture({ source, frame: new Rectangle(r.x, r.y, r.w, r.h) }));
    }

    // Background gradient: its own tiny texture, stretched.
    const gc = document.createElement('canvas');
    gc.width = 4;
    gc.height = 256;
    const g2 = gc.getContext('2d')!;
    const grad = g2.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, PAL.bgTop);
    grad.addColorStop(1, PAL.bgBottom);
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 4, 256);
    this.bg = new Sprite(Texture.from(gc));

    const layers = {
      board: new Container(),
      drag: new Container(),
      hud: new Container(),
      overlay: new Container(),
      top: new Container(),
    };
    const getJuice = () => this.juice;
    const particles = new Particles(this.tex('coin'));
    this.ctx = {
      game: opts.game,
      get juice() {
        return getJuice();
      },
      layout: computeLayout(app.screen.width, app.screen.height),
      tweens: new Tweens(),
      particles,
      shake: new Shake(),
      sfx: new Sfx(),
      atlasSource: source,
      tex: (name) => this.tex(name),
      hitStop: (ms) => {
        if (this.juice.layers.hitStop && ms > 0) this.freezeMs = Math.max(this.freezeMs, ms);
      },
      layers,
    };

    layers.board.addChild(this.boardPanel);
    this.world.addChild(this.bg, layers.board, layers.hud, layers.drag, layers.overlay, layers.top);
    app.stage.addChild(this.world);

    this.board = new BoardView(this.ctx);
    this.hud = new Hud(this.ctx);
    this.reward = new RewardMoment(this.ctx, this.hud, this.board);
    // Particles go last so coins fly over the dim overlay and into the wallet.
    layers.top.addChild(particles.layers[0], particles.layers[1]);

    this.reward.onDone = () => {
      if (opts.game.state.chests.length > 0) this.reward.present();
      else if (this.loopReward) this.replayReward();
    };
    opts.game.bus.on('chestQueued', () => {
      this.board.cancelDrag();
      this.reward.present();
    });

    this.layout();
    if (opts.prewarm !== false) this.prewarm();
    app.renderer.on('resize', () => this.layout());
    new ResizeObserver(() => app.queueResize()).observe(opts.host);
    this.hookDrawCalls();
    this.bindInput();
    app.ticker.add(this.update, this, UPDATE_PRIORITY.NORMAL);
    app.ticker.add(this.afterRender, this, UPDATE_PRIORITY.UTILITY);
    if (opts.game.state.chests.length > 0) this.reward.present();
  }

  get juice(): JuiceConfig {
    return this.bypass ? PRESETS.Flat : this.opts.juice();
  }

  get layoutInfo() {
    return this.ctx.layout;
  }

  get sfx(): Sfx {
    return this.ctx.sfx;
  }

  tex(name: string): Texture {
    const t = this.textures.get(name);
    if (!t) throw new Error(`Unknown texture: ${name}`);
    return t;
  }

  /** Grant a free chest and open it without waiting for a tap. */
  replayReward(): void {
    if (this.reward.state === 'waiting') {
      this.reward.tap();
      return;
    }
    if (this.reward.busy) return;
    this.reward.autoOpen = true;
    this.opts.game.grantChest();
  }

  setPaused(paused: boolean): void {
    if (paused) this.app.ticker.stop();
    else this.app.ticker.start();
  }

  /**
   * Debug: advance exactly n frames of 1/60 s by hand (pauses the real ticker).
   * Used to capture deterministic screenshots of the sequence; call setPaused(false) to resume.
   */
  stepFrames(n: number): void {
    const t = this.app.ticker;
    t.stop();
    let now = t.lastTime;
    for (let i = 0; i < n; i++) t.update((now += 1000 / 60));
  }

  /**
   * Measure real frames for a while and summarize them. Run it from the console:
   *   await juiceLab.stage.benchmark(8000, true)
   * With `reward` true the reward moment loops for the whole run (worst case).
   */
  benchmark(durationMs = 8000, reward = false): Promise<BenchResult> {
    const wasLooping = this.loopReward;
    if (reward) {
      this.loopReward = true;
      this.replayReward();
    }
    this.bench = { intervals: [], cpu: [], drawCalls: 0, particles: 0, sprites: 0 };
    return new Promise((resolve) => {
      window.setTimeout(() => {
        const b = this.bench!;
        this.bench = null;
        this.loopReward = wasLooping;
        const sorted = [...b.intervals].sort((x, y) => x - y);
        const avg = (list: number[]) => list.reduce((x, y) => x + y, 0) / Math.max(1, list.length);
        const round = (v: number) => Math.round(v * 100) / 100;
        resolve({
          frames: sorted.length,
          avgFps: round(1000 / avg(sorted)),
          p95FrameMs: round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
          worstFrameMs: round(sorted[sorted.length - 1] ?? 0),
          avgCpuMs: round(avg(b.cpu)),
          maxCpuMs: round(Math.max(0, ...b.cpu)),
          maxDrawCalls: b.drawCalls,
          maxParticles: b.particles,
          maxSprites: b.sprites,
          viewport: `${this.app.screen.width}x${this.app.screen.height} css px at ${this.app.renderer.resolution}x`,
        });
      }, durationMs);
    });
  }

  /** Facts for the build report and the Breakdown page. */
  report() {
    const r = this.app.renderer;
    return {
      renderer: r.name,
      resolution: r.resolution,
      canvasCss: [this.app.screen.width, this.app.screen.height],
      atlas: {
        width: this.atlas.canvas.width,
        height: this.atlas.canvas.height,
        sprites: Object.keys(this.atlas.regions).length,
        gpuBytes: this.atlas.canvas.width * this.atlas.canvas.height * 4,
      },
      particleBudget: PARTICLE_BUDGET,
      perf: { ...this.perf },
    };
  }

  /** One hidden render with every effect on stage, so nothing compiles mid game. */
  private prewarm(): void {
    const p = this.ctx.particles;
    for (const layer of [0, 1] as const) {
      // Enough particles to grow each layer's vertex buffer to its working size now.
      p.burst({ x: -200, y: -200, count: 300, tex: this.tex('sparkle'), layer, speedMin: 0, speedMax: 0, lifeMin: 1, lifeMax: 1, sizeMin: 2, sizeMax: 2 });
    }
    this.reward.prewarm(true);
    this.app.renderer.render(this.app.stage);
    this.reward.prewarm(false);
    p.clear();
  }

  // -------------------------------------------------------------------- layout

  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    if (w < 2 || h < 2) return;
    const l = computeLayout(w, h);
    this.ctx.layout = l;
    this.world.pivot.set(w / 2, h / 2);
    this.world.position.set(w / 2, h / 2);
    this.bg.position.set(-60, -60);
    this.bg.width = w + 120;
    this.bg.height = h + 120;
    const pad = l.cell * 0.14;
    this.boardPanel.clear();
    this.boardPanel.context.batchMode = 'batch';
    this.boardPanel
      .roundRect(l.board.x - pad, l.board.y - pad + 5, l.board.w + pad * 2, l.board.h + pad * 2, l.cell * 0.32)
      .fill({ color: 0x150c24, alpha: 0.4 });
    this.boardPanel
      .roundRect(l.board.x - pad, l.board.y - pad, l.board.w + pad * 2, l.board.h + pad * 2, l.cell * 0.32)
      .fill(hex(PAL.panel))
      .stroke({ color: hex(PAL.outline), width: 3 });
    this.board.cancelDrag();
    this.board.layout();
    this.hud.layout();
    this.reward.layout();
  }

  // --------------------------------------------------------------------- input

  private bindInput(): void {
    const canvas = this.app.canvas;
    canvas.style.touchAction = 'none';
    const pos = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    let active = -1;
    canvas.addEventListener('pointerdown', (e) => {
      if (active !== -1) return;
      this.ctx.sfx.unlock();
      if (!this.gotInput) {
        this.gotInput = true;
        this.opts.onFirstInput?.();
      }
      const { x, y } = pos(e);
      if (this.reward.busy) {
        this.reward.tap();
        return;
      }
      if (this.inputMode === 'none') return;
      const hit = this.inputMode === 'full' ? this.hud.hit(x, y) : null;
      if (hit?.kind === 'gen') {
        this.hud.pressGen();
        this.opts.game.spawn();
        return;
      }
      if (hit?.kind === 'order') {
        const order = this.hud.orderAt(hit.slot);
        if (order.ready) this.opts.game.deliver(order.id);
        else this.hud.wiggleCard(hit.slot);
        return;
      }
      if (this.board.pointerDown(x, y)) {
        active = e.pointerId;
        canvas.setPointerCapture(e.pointerId);
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== active) return;
      const { x, y } = pos(e);
      this.board.pointerMove(x, y);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== active) return;
      active = -1;
      const { x, y } = pos(e);
      if (e.type === 'pointercancel') this.board.cancelDrag();
      else this.board.pointerUp(x, y);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  // ---------------------------------------------------------------------- loop

  private update(): void {
    this.frameStart = performance.now();
    const real = Math.min(this.app.ticker.elapsedMS, 100);
    const j = this.juice;
    const c = this.ctx;
    c.sfx.setVolume(j.layers.sound ? j.volume : 0);

    let dt = real * j.timeScale;
    if (this.freezeMs > 0) {
      // Hit-stop: game time stands still, real time keeps counting it down.
      this.freezeMs -= real;
      dt = 0;
    }
    const alpha = this.stepper.advance(dt, (step) => {
      c.game.tick(step / 1000);
      c.particles.update(step / 1000);
    });
    c.tweens.update(dt);
    this.reward.update(dt);
    this.hud.update(dt);
    this.board.update(dt);
    c.particles.render(alpha);

    c.shake.update(real);
    this.world.position.set(c.layout.w / 2 + c.shake.x, c.layout.h / 2 + c.shake.y);
    this.world.rotation = c.shake.rot;

    // Perf readout, refreshed twice a second.
    this.frames++;
    this.fpsClock += this.app.ticker.elapsedMS;
    if (this.fpsClock >= 500) {
      this.perf.fps = Math.round((this.frames * 1000) / this.fpsClock);
      this.perf.frameMs = Math.round((this.cpuSum / this.frames) * 100) / 100;
      this.perf.sprites = countRenderables(this.app.stage) + c.particles.activeCount;
      this.perf.tweens = c.tweens.count;
      this.frames = 0;
      this.fpsClock = 0;
      this.cpuSum = 0;
    }
    this.perf.particles = c.particles.activeCount;
    this.perf.particlePool = c.particles.poolSize;
  }

  private afterRender(): void {
    const cpu = performance.now() - this.frameStart;
    this.cpuSum += cpu;
    this.perf.drawCalls = this.drawCounter;
    this.drawCounter = 0;
    const b = this.bench;
    if (b) {
      b.intervals.push(this.app.ticker.elapsedMS);
      b.cpu.push(cpu);
      b.drawCalls = Math.max(b.drawCalls, this.perf.drawCalls);
      b.particles = Math.max(b.particles, this.perf.particles);
      b.sprites = Math.max(b.sprites, countRenderables(this.app.stage) + this.perf.particles);
    }
  }

  /** Count real GL draw calls by wrapping the context's draw functions. */
  private hookDrawCalls(): void {
    const gl = (this.app.renderer as WebGLRenderer).gl as unknown as Record<string, (...args: unknown[]) => unknown>;
    if (!gl) return;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = gl[name];
      if (typeof original !== 'function') continue;
      gl[name] = (...args: unknown[]) => {
        this.drawCounter++;
        return original.apply(gl, args);
      };
    }
  }
}

function countRenderables(node: Container): number {
  if (!node.visible) return 0;
  let n = 'renderPipeId' in node && node.renderable ? 1 : 0;
  for (const child of node.children) n += countRenderables(child as Container);
  return n;
}
