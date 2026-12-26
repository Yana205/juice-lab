import { describe, expect, it } from 'vitest';
import { Easings, EASING_NAMES } from '../src/core/easing';
import { EventBus } from '../src/core/events';
import { FixedStepper } from '../src/core/fixedStep';
import { Game } from '../src/core/game';
import {
  DEFAULT_PRESET, exportPreset, hexToRgb, importPreset, LAYERS, PARAMS, PRESET_NAMES, PRESETS, sanitizeJuice,
} from '../src/core/juice';
import { Pool } from '../src/core/pool';
import { Rng } from '../src/core/rng';
import { deserialize, serialize } from '../src/core/save';
import { buildRewardTimeline } from '../src/core/timeline';

describe('Rng', () => {
  it('repeats for a seed and stays in range', () => {
    const a = new Rng(123);
    const b = new Rng(123);
    for (let i = 0; i < 200; i++) {
      const v = a.next();
      expect(v).toBe(b.next());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('can resume from its saved state', () => {
    const a = new Rng(5);
    a.next();
    const b = new Rng(a.state);
    expect(a.next()).toBe(b.next());
  });
});

describe('EventBus', () => {
  it('delivers, unsubscribes, and survives a handler removing itself', () => {
    const bus = new EventBus<{ ping: number }>();
    const seen: number[] = [];
    const off = bus.on('ping', (n) => {
      seen.push(n);
      off();
    });
    bus.on('ping', (n) => seen.push(n * 10));
    bus.emit('ping', 1);
    bus.emit('ping', 2);
    expect(seen).toEqual([1, 10, 20]);
  });
});

describe('Pool', () => {
  it('recycles objects and enforces the capacity', () => {
    let made = 0;
    const pool = new Pool(() => ({ id: made++ }), 2, 1);
    const a = pool.acquire()!;
    const b = pool.acquire()!;
    expect(pool.acquire()).toBeNull();
    expect(pool.inUse).toBe(2);
    pool.release(a);
    expect(pool.acquire()).toBe(a);
    expect(made).toBe(2);
    expect(b.id).toBe(1);
  });
});

describe('FixedStepper', () => {
  it('runs whole steps and returns the leftover as alpha', () => {
    const stepper = new FixedStepper(10, 5);
    let steps = 0;
    const alpha = stepper.advance(25, () => steps++);
    expect(steps).toBe(2);
    expect(alpha).toBeCloseTo(0.5);
    stepper.advance(5, () => steps++);
    expect(steps).toBe(3);
  });

  it('caps catch-up steps after a long pause', () => {
    const stepper = new FixedStepper(10, 5);
    let steps = 0;
    stepper.advance(10000, () => steps++);
    expect(steps).toBe(5);
  });
});

describe('easing', () => {
  it('every curve starts at 0 and ends at 1', () => {
    for (const name of EASING_NAMES) {
      expect(Easings[name](0)).toBeCloseTo(0, 5);
      expect(Easings[name](1)).toBeCloseTo(1, 5);
    }
  });

  it('backOut overshoots', () => {
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(Easings.backOut))).toBeGreaterThan(1);
  });
});

describe('save', () => {
  it('round trips a state', () => {
    const state = Game.newState(11);
    state.coins = 250;
    state.chests.push({ coins: 10, energy: 1, bonusTier: 2 });
    expect(deserialize(serialize(state))).toEqual(state);
  });

  it('rejects corrupt or foreign data', () => {
    const good = Game.newState(11);
    expect(deserialize(null)).toBeNull();
    expect(deserialize('{nope')).toBeNull();
    expect(deserialize('42')).toBeNull();
    expect(deserialize(JSON.stringify({ ...good, version: 99 }))).toBeNull();
    expect(deserialize(JSON.stringify({ ...good, cells: [1, 2, 3] }))).toBeNull();
    expect(deserialize(JSON.stringify({ ...good, cells: good.cells.map(() => 99) }))).toBeNull();
    expect(deserialize(JSON.stringify({ ...good, coins: -5 }))).toBeNull();
    expect(deserialize(JSON.stringify({ ...good, orders: [] }))).toBeNull();
  });
});

describe('juice config', () => {
  it('all presets are already valid (sanitize is a no-op)', () => {
    for (const name of PRESET_NAMES) expect(sanitizeJuice(PRESETS[name])).toEqual(PRESETS[name]);
  });

  it('Flat turns every layer off', () => {
    expect(Object.values(PRESETS.Flat.layers).some(Boolean)).toBe(false);
    expect(Object.keys(PRESETS.Flat.layers)).toHaveLength(LAYERS.length);
  });

  it('clamps numbers, drops unknown keys and bad values', () => {
    const c = sanitizeJuice({
      particleCount: 99999,
      shakeAmp: -4,
      easing: 'wobble',
      dissolveEdgeColor: 'red',
      evil: true,
      layers: { sound: false, nope: true, flash: 'yes' },
    });
    const spec = PARAMS.find((p) => p.key === 'particleCount')!;
    expect(c.particleCount).toBe(spec.max);
    expect(c.shakeAmp).toBe(0);
    expect(c.easing).toBe(PRESETS[DEFAULT_PRESET].easing);
    expect(c.dissolveEdgeColor).toBe(PRESETS[DEFAULT_PRESET].dissolveEdgeColor);
    expect(c.layers.sound).toBe(false);
    expect(c.layers.flash).toBe(true);
    expect('evil' in c).toBe(false);
    expect('nope' in c.layers).toBe(false);
  });

  it('export then import gives the same config', () => {
    const text = exportPreset('Mine', PRESETS['Over the top']);
    expect(importPreset(text)).toEqual({ name: 'Mine', config: PRESETS['Over the top'] });
  });

  it('import rejects non preset files with a readable error', () => {
    expect(() => importPreset('not json')).toThrow('Not valid JSON');
    expect(() => importPreset('{"a":1}')).toThrow('Not a Juice Lab preset file');
  });

  it('converts hex colors for shaders', () => {
    expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0]);
  });
});

describe('reward timeline', () => {
  it('cues are inside the total length and the pop exists in every preset', () => {
    for (const name of PRESET_NAMES) {
      const tl = buildRewardTimeline(PRESETS[name]);
      expect(tl.get('pop')).toBeDefined();
      for (const cue of tl.cues) {
        expect(cue.start).toBeGreaterThanOrEqual(0);
        expect(cue.start + cue.dur).toBeLessThanOrEqual(tl.total);
      }
    }
  });

  it('Flat has no juice cues and is shorter than the default', () => {
    const flat = buildRewardTimeline(PRESETS.Flat);
    const casual = buildRewardTimeline(PRESETS['Casual mobile']);
    expect(flat.cues.filter((c) => c.layer)).toHaveLength(0);
    expect(flat.total).toBeLessThan(casual.total);
  });

  it('impact cues share the pop frame', () => {
    const tl = buildRewardTimeline(PRESETS['Casual mobile']);
    const pop = tl.get('pop')!.start;
    for (const id of ['hitStop', 'flash', 'shake', 'rays', 'burst'] as const) {
      expect(tl.get(id)!.start).toBe(pop);
    }
  });

  it('coins fly only after the burst has scattered', () => {
    const tl = buildRewardTimeline(PRESETS['Casual mobile']);
    const burst = tl.get('burst')!;
    expect(tl.get('coinFly')!.start).toBe(burst.start + burst.dur);
  });
});

describe('documented timing', () => {
  // README.md and docs/BREAKDOWN.md print this table. If it changes, update them.
  it('Casual mobile matches the published table', () => {
    const tl = buildRewardTimeline(PRESETS['Casual mobile']);
    const table = tl.cues.map((c) => [c.id, c.start, c.start + c.dur]);
    expect(table).toEqual([
      ['anticipation', 0, 620],
      ['crouch', 620, 730],
      ['pop', 730, 990],
      ['hitStop', 730, 790],
      ['flash', 730, 890],
      ['shake', 730, 1110],
      ['rays', 730, 1050],
      ['burst', 730, 1250],
      ['coinFly', 1250, 1986],
      ['counter', 1550, 1986],
      ['reveal', 1100, 1850],
      ['hold', 1986, 2436],
      ['outro', 2436, 2916],
    ]);
    expect(tl.total).toBe(2916);
  });
});
