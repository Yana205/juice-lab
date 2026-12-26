/**
 * Pooled particle system on top of Pixi's ParticleContainer.
 *
 * - Fixed capacity (the budget). When the pool is empty, spawns are skipped.
 * - Simulated at a fixed timestep, drawn with interpolation between the last two states.
 * - Two layers: normal blend (coins, confetti) and additive (sparks, rings, glows).
 *   Each layer is one draw call no matter how many particles are alive.
 * - Coins have a second phase: after scattering they "home" to a target along a curve.
 */
import { Particle, ParticleContainer, type Texture } from 'pixi.js';
import { lerp, quadIn } from '../core/easing';
import { Pool } from '../core/pool';

export const PARTICLE_BUDGET = 700;

interface P {
  sprite: Particle;
  layer: 0 | 1;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  age: number;
  life: number;
  delay: number;
  rot: number;
  vrot: number;
  s0: number;
  s1: number;
  scale: number;
  alpha: number;
  /** Fake 3D coin flip: scaleX follows cos(phase). 0 disables. */
  flipSpeed: number;
  phase: number;
  /** Seconds after which the particle starts homing, or -1. */
  homeAfter: number;
  homing: boolean;
  hx0: number;
  hy0: number;
  hcx: number;
  hcy: number;
  ht: number;
  hdur: number;
  target: (() => { x: number; y: number }) | null;
  onArrive: (() => void) | null;
}

export interface BurstOpts {
  x: number;
  y: number;
  count: number;
  tex: Texture;
  layer?: 0 | 1;
  /** Emission cone in radians (0 is right, -PI/2 is up). */
  angleMin?: number;
  angleMax?: number;
  speedMin: number;
  speedMax: number;
  gravity?: number;
  drag?: number;
  lifeMin: number;
  lifeMax: number;
  /** Size in pixels at birth and at death. */
  sizeMin: number;
  sizeMax: number;
  endScale?: number;
  tints?: number[];
  spin?: number;
  flip?: boolean;
  /** Spawn inside this radius instead of at a point. */
  radius?: number;
  /** Stagger births over this many seconds. */
  stagger?: number;
  homeAfter?: number;
  homeDur?: number;
  target?: () => { x: number; y: number };
  onArrive?: (index: number) => void;
}

export class Particles {
  readonly layers: [ParticleContainer, ParticleContainer];
  private pool: Pool<P>;
  private active: P[] = [];

  constructor(placeholder: Texture) {
    const make = () =>
      new ParticleContainer({
        dynamicProperties: { position: true, rotation: true, vertex: true, color: true, uvs: false },
      });
    this.layers = [make(), make()];
    this.layers[1].blendMode = 'add';
    this.pool = new Pool<P>(
      () => ({
        sprite: new Particle({ texture: placeholder, anchorX: 0.5, anchorY: 0.5 }),
        layer: 0, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, gravity: 0, drag: 0, age: 0, life: 1, delay: 0,
        rot: 0, vrot: 0, s0: 1, s1: 1, scale: 1, alpha: 1, flipSpeed: 0, phase: 0, homeAfter: -1,
        homing: false, hx0: 0, hy0: 0, hcx: 0, hcy: 0, ht: 0, hdur: 0.4, target: null, onArrive: null,
      }),
      PARTICLE_BUDGET,
      // Create the whole budget up front: no allocation ever happens during play.
      PARTICLE_BUDGET,
    );
  }

  get activeCount(): number {
    return this.active.length;
  }

  get poolSize(): number {
    return this.pool.size;
  }

  burst(o: BurstOpts): void {
    const a0 = o.angleMin ?? 0;
    const a1 = o.angleMax ?? Math.PI * 2;
    for (let i = 0; i < o.count; i++) {
      const p = this.pool.acquire();
      if (!p) return; // budget spent
      const angle = lerp(a0, a1, Math.random());
      const speed = lerp(o.speedMin, o.speedMax, Math.random());
      const rad = o.radius ? Math.sqrt(Math.random()) * o.radius : 0;
      const ra = Math.random() * Math.PI * 2;
      p.layer = o.layer ?? 0;
      p.x = p.px = o.x + Math.cos(ra) * rad;
      p.y = p.py = o.y + Math.sin(ra) * rad;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.gravity = o.gravity ?? 0;
      p.drag = o.drag ?? 0;
      p.age = 0;
      p.life = lerp(o.lifeMin, o.lifeMax, Math.random());
      p.delay = o.stagger ? (i / Math.max(1, o.count)) * o.stagger : 0;
      p.rot = o.spin ? Math.random() * Math.PI * 2 : 0;
      p.vrot = o.spin ? (Math.random() - 0.5) * 2 * o.spin : 0;
      const size = lerp(o.sizeMin, o.sizeMax, Math.random());
      p.s0 = size / o.tex.width;
      p.s1 = p.s0 * (o.endScale ?? 1);
      p.scale = p.s0;
      p.alpha = 1;
      p.flipSpeed = o.flip ? 9 + Math.random() * 8 : 0;
      p.phase = Math.random() * Math.PI * 2;
      p.homeAfter = o.homeAfter !== undefined ? o.homeAfter + (i / Math.max(1, o.count)) * (o.homeDur ?? 0) : -1;
      p.homing = false;
      p.hdur = 0.34 + Math.random() * 0.12;
      p.target = o.target ?? null;
      const idx = i;
      p.onArrive = o.onArrive ? () => o.onArrive!(idx) : null;
      const s = p.sprite;
      s.texture = o.tex;
      s.tint = o.tints ? o.tints[i % o.tints.length] : 0xffffff;
      s.alpha = p.delay > 0 ? 0 : 1;
      s.x = p.x;
      s.y = p.y;
      s.scaleX = s.scaleY = p.delay > 0 ? 0 : p.s0;
      s.rotation = p.rot;
      this.layers[p.layer].addParticle(s);
      this.active.push(p);
    }
  }

  /** One fixed simulation step. */
  update(dt: number): void {
    const list = this.active;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.px = p.x;
      p.py = p.y;
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      p.age += dt;
      p.phase += p.flipSpeed * dt;
      p.rot += p.vrot * dt;
      if (p.homing) {
        p.ht += dt / p.hdur;
        const k = quadIn(Math.min(1, p.ht));
        const t = p.target!();
        const u = 1 - k;
        // Quadratic bezier: start, a control point off to the side, the wallet.
        p.x = u * u * p.hx0 + 2 * u * k * p.hcx + k * k * t.x;
        p.y = u * u * p.hy0 + 2 * u * k * p.hcy + k * k * t.y;
        p.scale = p.s0 * (1 - 0.35 * k);
        if (p.ht >= 1) {
          p.onArrive?.();
          this.kill(i);
        }
        continue;
      }
      p.vy += p.gravity * dt;
      if (p.drag > 0) {
        const f = Math.max(0, 1 - p.drag * dt);
        p.vx *= f;
        p.vy *= f;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.homeAfter >= 0 && p.target) {
        if (p.age >= p.homeAfter) {
          p.homing = true;
          p.ht = 0;
          p.hx0 = p.x;
          p.hy0 = p.y;
          const t = p.target();
          // Control point: sideways from the midpoint, so each coin takes its own arc.
          const mx = (p.x + t.x) / 2;
          const my = (p.y + t.y) / 2;
          const nx = -(t.y - p.y);
          const ny = t.x - p.x;
          const bend = (Math.random() - 0.5) * 0.9;
          p.hcx = mx + nx * bend;
          p.hcy = my + ny * bend;
          p.px = p.x;
          p.py = p.y;
        }
        continue;
      }
      const k = p.age / p.life;
      if (k >= 1) {
        this.kill(i);
        continue;
      }
      p.scale = lerp(p.s0, p.s1, k);
      // Hold full alpha for 60% of life, then fade.
      p.alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    }
  }

  /** Copy interpolated state to the sprites. alpha is the leftover fraction of a step. */
  render(alpha: number): void {
    for (const p of this.active) {
      if (p.delay > 0) continue;
      const s = p.sprite;
      s.x = lerp(p.px, p.x, alpha);
      s.y = lerp(p.py, p.y, alpha);
      s.rotation = p.rot;
      s.scaleY = p.scale;
      s.scaleX = p.flipSpeed ? p.scale * Math.cos(p.phase) : p.scale;
      s.alpha = p.alpha;
    }
  }

  clear(): void {
    for (let i = this.active.length - 1; i >= 0; i--) this.kill(i);
  }

  private kill(i: number): void {
    const list = this.active;
    const p = list[i];
    this.layers[p.layer].removeParticle(p.sprite);
    p.onArrive = null;
    p.target = null;
    list[i] = list[list.length - 1];
    list.pop();
    this.pool.release(p);
  }
}
