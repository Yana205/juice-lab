/**
 * Game logic core: board state, merge rules, generator energy, orders and chests.
 * Pure TypeScript, no renderer, no DOM, no timers. It is driven by commands
 * (spawn, move, deliver, openChest, tick) and reports what happened on an event bus.
 */
import { EventBus } from './events';
import { Rng } from './rng';

export const COLS = 5;
export const ROWS = 6;
export const CELL_COUNT = COLS * ROWS;
export const MAX_TIER = 7;
export const ENERGY_MAX = 30;
/** Seconds to regenerate one energy. Short on purpose: this is a demo, not a store. */
export const ENERGY_REGEN_SEC = 5;
/** Merges closer together than this (in game seconds) build a combo. */
export const COMBO_WINDOW_SEC = 2.5;
export const SAVE_VERSION = 1;

export const TIER_NAMES = ['', 'Spark', 'Dewdrop', 'Sprout', 'Blossom', 'Toadstool', 'Lantern', 'Moon'] as const;

export interface ChestReward {
  coins: number;
  energy: number;
  /** Tier of the bonus item revealed out of the chest. */
  bonusTier: number;
}

export interface Order {
  id: number;
  /** Tiers that must be on the board to deliver, for example [3, 3] or [4]. */
  needs: number[];
  reward: ChestReward;
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  /** Row-major grid, 0 means empty, 1..MAX_TIER is an item tier. */
  cells: number[];
  energy: number;
  /** Seconds accumulated towards the next regenerated energy. */
  energyTimer: number;
  coins: number;
  orders: Order[];
  nextOrderId: number;
  delivered: number;
  /** Chests earned but not opened yet. */
  chests: ChestReward[];
  merges: number;
}

export type RejectReason = 'noEnergy' | 'boardFull' | 'empty' | 'same' | 'notReady' | 'noChest';

export type GameEvents = {
  spawned: { cell: number; tier: number };
  moved: { from: number; to: number };
  swapped: { a: number; b: number };
  merged: { from: number; to: number; tier: number; combo: number };
  rejected: { reason: RejectReason; cell: number };
  energy: { energy: number; max: number };
  coins: { coins: number; delta: number };
  ordersChanged: { orders: Order[] };
  orderDelivered: { order: Order; slot: number; cells: number[] };
  chestQueued: { count: number };
  chestOpened: { reward: ChestReward; bonusCell: number; coinsGained: number };
  reset: { state: GameState };
};

/** Coin value of an item, used when a bonus item has no free cell to land on. */
export function tierValue(tier: number): number {
  return 5 * Math.pow(2, tier);
}

export function cellOf(col: number, row: number): number {
  return row * COLS + col;
}

export class Game {
  readonly bus: EventBus<GameEvents>;
  state: GameState;
  private rng: Rng;
  /** Game time in seconds, only advanced by tick(). Drives the combo window. */
  private time = 0;
  private lastMergeAt = -Infinity;
  private combo = 0;

  constructor(bus: EventBus<GameEvents>, state: GameState) {
    this.bus = bus;
    this.state = state;
    this.rng = new Rng(state.rngState);
  }

  static newState(seed: number): GameState {
    const rng = new Rng(seed);
    const cells = new Array<number>(CELL_COUNT).fill(0);
    // A few starter items so the first merge is one drag away.
    for (const tier of [1, 1, 2, 2, 1, 2]) {
      let cell = rng.int(CELL_COUNT);
      while (cells[cell] !== 0) cell = (cell + 1) % CELL_COUNT;
      cells[cell] = tier;
    }
    const state: GameState = {
      version: SAVE_VERSION,
      seed,
      rngState: 0,
      cells,
      energy: ENERGY_MAX,
      energyTimer: 0,
      coins: 0,
      orders: [],
      nextOrderId: 1,
      delivered: 0,
      chests: [],
      merges: 0,
    };
    state.orders = [makeOrder(state, rng, 0), makeOrder(state, rng, 1)];
    state.rngState = rng.state;
    return state;
  }

  /** Replace the whole state (new game or loaded save) and tell the views. */
  load(state: GameState): void {
    this.state = state;
    this.rng = new Rng(state.rngState);
    this.combo = 0;
    this.lastMergeAt = -Infinity;
    this.bus.emit('reset', { state });
  }

  /** Advance game time. Call with a fixed step. */
  tick(dtSec: number): void {
    this.time += dtSec;
    const s = this.state;
    if (s.energy >= ENERGY_MAX) {
      s.energyTimer = 0;
      return;
    }
    s.energyTimer += dtSec;
    let changed = false;
    while (s.energyTimer >= ENERGY_REGEN_SEC && s.energy < ENERGY_MAX) {
      s.energyTimer -= ENERGY_REGEN_SEC;
      s.energy++;
      changed = true;
    }
    if (s.energy >= ENERGY_MAX) s.energyTimer = 0;
    if (changed) this.bus.emit('energy', { energy: s.energy, max: ENERGY_MAX });
  }

  /** Generator: spend 1 energy, put a tier 1 (sometimes tier 2) item on a free cell. */
  spawn(): boolean {
    const s = this.state;
    if (s.energy < 1) return this.reject('noEnergy', -1);
    const cell = this.randomEmptyCell();
    if (cell < 0) return this.reject('boardFull', -1);
    const tier = this.rng.next() < 0.8 ? 1 : 2;
    s.energy--;
    s.cells[cell] = tier;
    this.commitRng();
    this.bus.emit('spawned', { cell, tier });
    this.bus.emit('energy', { energy: s.energy, max: ENERGY_MAX });
    return true;
  }

  /**
   * Drag an item from one cell to another.
   * Empty target: move. Same tier (below max): merge up. Anything else: swap.
   */
  move(from: number, to: number): boolean {
    const s = this.state;
    if (!validCell(from) || !validCell(to)) return this.reject('empty', from);
    const a = s.cells[from];
    if (a === 0) return this.reject('empty', from);
    if (from === to) return this.reject('same', from);
    const b = s.cells[to];
    if (b === 0) {
      s.cells[to] = a;
      s.cells[from] = 0;
      this.bus.emit('moved', { from, to });
    } else if (a === b && a < MAX_TIER) {
      s.cells[from] = 0;
      s.cells[to] = a + 1;
      s.merges++;
      this.combo = this.time - this.lastMergeAt <= COMBO_WINDOW_SEC ? this.combo + 1 : 1;
      this.lastMergeAt = this.time;
      this.bus.emit('merged', { from, to, tier: a + 1, combo: this.combo });
    } else {
      s.cells[from] = b;
      s.cells[to] = a;
      this.bus.emit('swapped', { a: from, b: to });
    }
    return true;
  }

  /** Cells that would be consumed by delivering this order, or null if not ready. */
  findDeliveryCells(order: Order): number[] | null {
    const used = new Set<number>();
    for (const tier of order.needs) {
      const cell = this.state.cells.findIndex((t, i) => t === tier && !used.has(i));
      if (cell < 0) return null;
      used.add(cell);
    }
    return [...used];
  }

  /** Hand in an order: consumes the items, queues a chest, rolls a new order. */
  deliver(orderId: number): boolean {
    const s = this.state;
    const slot = s.orders.findIndex((o) => o.id === orderId);
    if (slot < 0) return this.reject('notReady', -1);
    const order = s.orders[slot];
    const cells = this.findDeliveryCells(order);
    if (!cells) return this.reject('notReady', -1);
    for (const c of cells) s.cells[c] = 0;
    s.delivered++;
    s.chests.push(order.reward);
    s.orders[slot] = makeOrder(s, this.rng, slot);
    this.commitRng();
    this.bus.emit('orderDelivered', { order, slot, cells });
    this.bus.emit('ordersChanged', { orders: s.orders });
    this.bus.emit('chestQueued', { count: s.chests.length });
    return true;
  }

  /** Demo helper for the Juice panel: a free chest so the reward can be replayed. */
  grantChest(): void {
    const s = this.state;
    s.chests.push({ coins: 120, energy: 3, bonusTier: 2 + this.rng.int(3) });
    this.commitRng();
    this.bus.emit('chestQueued', { count: s.chests.length });
  }

  /** Open the oldest queued chest and apply its reward to the state. */
  openChest(): boolean {
    const s = this.state;
    const reward = s.chests.shift();
    if (!reward) return this.reject('noChest', -1);
    let coinsGained = reward.coins;
    const bonusCell = this.randomEmptyCell();
    if (bonusCell >= 0) s.cells[bonusCell] = reward.bonusTier;
    else coinsGained += tierValue(reward.bonusTier);
    s.coins += coinsGained;
    // Chest energy may overflow the cap, regeneration just pauses while above it.
    s.energy += reward.energy;
    this.commitRng();
    this.bus.emit('chestOpened', { reward, bonusCell, coinsGained });
    this.bus.emit('coins', { coins: s.coins, delta: coinsGained });
    this.bus.emit('energy', { energy: s.energy, max: ENERGY_MAX });
    return true;
  }

  private randomEmptyCell(): number {
    const empty: number[] = [];
    this.state.cells.forEach((t, i) => {
      if (t === 0) empty.push(i);
    });
    return empty.length ? this.rng.pick(empty) : -1;
  }

  private commitRng(): void {
    this.state.rngState = this.rng.state;
  }

  private reject(reason: RejectReason, cell: number): false {
    this.bus.emit('rejected', { reason, cell });
    return false;
  }
}

function validCell(c: number): boolean {
  return Number.isInteger(c) && c >= 0 && c < CELL_COUNT;
}

/** Orders get harder with progress: higher tiers, then two items at once. */
function makeOrder(state: GameState, rng: Rng, slot: number): Order {
  const level = state.delivered;
  const base = Math.min(MAX_TIER - 1, 3 + Math.floor(level / 3));
  // Slot 0 is the easier order, slot 1 the stretch one, so the two never look the same.
  const want = slot === 0 ? base - (level >= 1 && rng.next() < 0.35 ? 1 : 0) : base + 1;
  const tier = Math.max(2, Math.min(MAX_TIER - 1, want));
  const needs = [tier];
  if (level >= 2 && rng.next() < 0.45) needs.push(Math.max(2, tier - 1 - rng.int(2)));
  const coins = needs.reduce((sum, t) => sum + tierValue(t), 0);
  return {
    id: state.nextOrderId++,
    needs,
    reward: { coins, energy: 4 + needs.length * 2, bonusTier: Math.max(2, Math.min(4, tier - 1)) },
  };
}
