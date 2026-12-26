import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import {
  CELL_COUNT,
  COMBO_WINDOW_SEC,
  ENERGY_MAX,
  ENERGY_REGEN_SEC,
  Game,
  MAX_TIER,
  tierValue,
  type GameEvents,
  type GameState,
} from '../src/core/game';

function setup(seed = 42, mutate?: (s: GameState) => void) {
  const bus = new EventBus<GameEvents>();
  const state = Game.newState(seed);
  mutate?.(state);
  const game = new Game(bus, state);
  const log: { type: string; payload: unknown }[] = [];
  const types: (keyof GameEvents)[] = [
    'spawned', 'moved', 'swapped', 'merged', 'rejected', 'energy', 'coins',
    'ordersChanged', 'orderDelivered', 'chestQueued', 'chestOpened', 'reset',
  ];
  for (const t of types) bus.on(t, (payload) => log.push({ type: t, payload }));
  return { bus, game, log };
}

const emptyBoard = (s: GameState) => s.cells.fill(0);

describe('new game', () => {
  it('is deterministic for a seed', () => {
    expect(Game.newState(7)).toEqual(Game.newState(7));
    expect(Game.newState(7).cells).not.toEqual(Game.newState(8).cells);
  });

  it('starts with full energy, starter items and two orders', () => {
    const s = Game.newState(1);
    expect(s.cells).toHaveLength(CELL_COUNT);
    expect(s.cells.filter((t) => t > 0)).toHaveLength(6);
    expect(s.energy).toBe(ENERGY_MAX);
    expect(s.orders).toHaveLength(2);
    expect(new Set(s.orders.map((o) => o.id)).size).toBe(2);
  });
});

describe('spawn', () => {
  it('costs one energy and fills an empty cell with tier 1 or 2', () => {
    const { game, log } = setup(3, emptyBoard);
    expect(game.spawn()).toBe(true);
    expect(game.state.energy).toBe(ENERGY_MAX - 1);
    const ev = log.find((e) => e.type === 'spawned')!.payload as GameEvents['spawned'];
    expect([1, 2]).toContain(ev.tier);
    expect(game.state.cells[ev.cell]).toBe(ev.tier);
  });

  it('is rejected without energy', () => {
    const { game, log } = setup(3, (s) => (s.energy = 0));
    expect(game.spawn()).toBe(false);
    expect(log.at(-1)).toEqual({ type: 'rejected', payload: { reason: 'noEnergy', cell: -1 } });
  });

  it('is rejected on a full board and keeps the energy', () => {
    const { game } = setup(3, (s) => s.cells.fill(1));
    expect(game.spawn()).toBe(false);
    expect(game.state.energy).toBe(ENERGY_MAX);
  });

  it('same seed and same inputs give the same board', () => {
    const a = setup(99, emptyBoard).game;
    const b = setup(99, emptyBoard).game;
    for (let i = 0; i < 12; i++) {
      a.spawn();
      b.spawn();
    }
    expect(a.state.cells).toEqual(b.state.cells);
  });
});

describe('move', () => {
  it('moves into an empty cell', () => {
    const { game, log } = setup(1, (s) => {
      emptyBoard(s);
      s.cells[0] = 3;
    });
    expect(game.move(0, 7)).toBe(true);
    expect(game.state.cells[0]).toBe(0);
    expect(game.state.cells[7]).toBe(3);
    expect(log.at(-1)!.type).toBe('moved');
  });

  it('merges two equal tiers into the next tier on the target cell', () => {
    const { game, log } = setup(1, (s) => {
      emptyBoard(s);
      s.cells[0] = 2;
      s.cells[1] = 2;
    });
    expect(game.move(0, 1)).toBe(true);
    expect(game.state.cells[0]).toBe(0);
    expect(game.state.cells[1]).toBe(3);
    expect(game.state.merges).toBe(1);
    expect(log.at(-1)).toEqual({ type: 'merged', payload: { from: 0, to: 1, tier: 3, combo: 1 } });
  });

  it('swaps different tiers', () => {
    const { game, log } = setup(1, (s) => {
      emptyBoard(s);
      s.cells[0] = 2;
      s.cells[1] = 5;
    });
    game.move(0, 1);
    expect(game.state.cells.slice(0, 2)).toEqual([5, 2]);
    expect(log.at(-1)!.type).toBe('swapped');
  });

  it('does not merge past the max tier, it swaps instead', () => {
    const { game } = setup(1, (s) => {
      emptyBoard(s);
      s.cells[0] = MAX_TIER;
      s.cells[1] = MAX_TIER;
    });
    game.move(0, 1);
    expect(game.state.cells.slice(0, 2)).toEqual([MAX_TIER, MAX_TIER]);
    expect(game.state.merges).toBe(0);
  });

  it('rejects empty source, same cell and out of range cells', () => {
    const { game } = setup(1, (s) => {
      emptyBoard(s);
      s.cells[0] = 1;
    });
    expect(game.move(5, 6)).toBe(false);
    expect(game.move(0, 0)).toBe(false);
    expect(game.move(0, 999)).toBe(false);
    expect(game.move(-1, 0)).toBe(false);
    expect(game.state.cells[0]).toBe(1);
  });

  it('builds a combo inside the window and resets after it', () => {
    const { game, log } = setup(1, (s) => {
      emptyBoard(s);
      [1, 1, 1, 1, 1, 1].forEach((t, i) => (s.cells[i] = t));
    });
    const combos = () => log.filter((e) => e.type === 'merged').map((e) => (e.payload as GameEvents['merged']).combo);
    game.move(0, 1);
    game.tick(1);
    game.move(2, 3);
    expect(combos()).toEqual([1, 2]);
    game.tick(COMBO_WINDOW_SEC + 0.1);
    game.move(4, 5);
    expect(combos()).toEqual([1, 2, 1]);
  });
});

describe('energy', () => {
  it('regenerates one energy per interval up to the cap', () => {
    const { game } = setup(1, (s) => (s.energy = ENERGY_MAX - 2));
    game.tick(ENERGY_REGEN_SEC - 0.01);
    expect(game.state.energy).toBe(ENERGY_MAX - 2);
    game.tick(0.02);
    expect(game.state.energy).toBe(ENERGY_MAX - 1);
    game.tick(ENERGY_REGEN_SEC * 10);
    expect(game.state.energy).toBe(ENERGY_MAX);
    expect(game.state.energyTimer).toBe(0);
  });
});

describe('orders and chests', () => {
  it('is not deliverable until the items are on the board', () => {
    const { game } = setup(1, emptyBoard);
    const order = game.state.orders[0];
    expect(game.findDeliveryCells(order)).toBeNull();
    expect(game.deliver(order.id)).toBe(false);
  });

  it('needs two separate items when an order asks for the same tier twice', () => {
    const { game } = setup(1, (s) => {
      emptyBoard(s);
      s.orders[0].needs = [3, 3];
      s.cells[4] = 3;
    });
    expect(game.findDeliveryCells(game.state.orders[0])).toBeNull();
    game.state.cells[9] = 3;
    expect(game.findDeliveryCells(game.state.orders[0])!.sort()).toEqual([4, 9]);
  });

  it('delivering consumes the items, queues a chest and rolls a new order', () => {
    const { game, log } = setup(1, emptyBoard);
    const order = game.state.orders[0];
    order.needs.forEach((t, i) => (game.state.cells[i] = t));
    expect(game.deliver(order.id)).toBe(true);
    expect(game.state.cells.every((t) => t === 0)).toBe(true);
    expect(game.state.chests).toEqual([order.reward]);
    expect(game.state.delivered).toBe(1);
    expect(game.state.orders[0].id).not.toBe(order.id);
    expect(log.map((e) => e.type)).toEqual(['orderDelivered', 'ordersChanged', 'chestQueued']);
  });

  it('opening a chest pays coins and energy and places the bonus item', () => {
    const { game, log } = setup(1, (s) => {
      emptyBoard(s);
      s.chests.push({ coins: 100, energy: 5, bonusTier: 3 });
    });
    expect(game.openChest()).toBe(true);
    const ev = log.find((e) => e.type === 'chestOpened')!.payload as GameEvents['chestOpened'];
    expect(game.state.coins).toBe(100);
    expect(game.state.energy).toBe(ENERGY_MAX + 5);
    expect(game.state.cells[ev.bonusCell]).toBe(3);
    expect(game.state.chests).toHaveLength(0);
  });

  it('converts the bonus item to coins when the board is full', () => {
    const { game, log } = setup(1, (s) => {
      s.cells.fill(1);
      s.chests.push({ coins: 100, energy: 0, bonusTier: 3 });
    });
    game.openChest();
    const ev = log.find((e) => e.type === 'chestOpened')!.payload as GameEvents['chestOpened'];
    expect(ev.bonusCell).toBe(-1);
    expect(game.state.coins).toBe(100 + tierValue(3));
  });

  it('rejects opening when there is no chest', () => {
    const { game } = setup(1);
    expect(game.openChest()).toBe(false);
  });

  it('orders never ask for the max tier and always pay something', () => {
    const { game } = setup(5, emptyBoard);
    for (let i = 0; i < 40; i++) {
      const order = game.state.orders[i % 2];
      order.needs.forEach((t, j) => (game.state.cells[j] = t));
      expect(game.deliver(order.id)).toBe(true);
      game.state.chests.length = 0;
      for (const o of game.state.orders) {
        expect(o.needs.every((t) => t >= 2 && t < MAX_TIER)).toBe(true);
        expect(o.reward.coins).toBeGreaterThan(0);
      }
    }
  });
});
