/**
 * Save and load. The core only turns state into a string and back (with validation),
 * the caller decides where the string lives (localStorage in the app, memory in tests).
 */
import { CELL_COUNT, MAX_TIER, SAVE_VERSION, type ChestReward, type GameState, type Order } from './game';

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown, lo: number, hi: number): v is number =>
  isNum(v) && Number.isInteger(v) && v >= lo && v <= hi;

function isReward(v: unknown): v is ChestReward {
  const r = v as ChestReward;
  return !!r && isInt(r.coins, 0, 1e9) && isInt(r.energy, 0, 1000) && isInt(r.bonusTier, 1, MAX_TIER);
}

function isOrder(v: unknown): v is Order {
  const o = v as Order;
  return (
    !!o &&
    isInt(o.id, 0, 1e9) &&
    Array.isArray(o.needs) &&
    o.needs.length > 0 &&
    o.needs.length <= 3 &&
    o.needs.every((t) => isInt(t, 1, MAX_TIER)) &&
    isReward(o.reward)
  );
}

/** Returns a valid state, or null when the text is corrupt or from another version. */
export function deserialize(text: string | null | undefined): GameState | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const s = raw as GameState;
  if (!s || typeof s !== 'object') return null;
  if (s.version !== SAVE_VERSION) return null;
  if (!Array.isArray(s.cells) || s.cells.length !== CELL_COUNT) return null;
  if (!s.cells.every((t) => isInt(t, 0, MAX_TIER))) return null;
  if (!isNum(s.seed) || !isNum(s.rngState)) return null;
  if (!isInt(s.energy, 0, 100000) || !isNum(s.energyTimer) || s.energyTimer < 0) return null;
  if (!isInt(s.coins, 0, 1e12) || !isInt(s.nextOrderId, 0, 1e9)) return null;
  if (!isInt(s.delivered, 0, 1e9) || !isInt(s.merges, 0, 1e9)) return null;
  if (!Array.isArray(s.orders) || s.orders.length !== 2 || !s.orders.every(isOrder)) return null;
  if (!Array.isArray(s.chests) || !s.chests.every(isReward)) return null;
  return {
    version: s.version,
    seed: s.seed,
    rngState: s.rngState,
    cells: [...s.cells],
    energy: s.energy,
    energyTimer: s.energyTimer,
    coins: s.coins,
    orders: s.orders.map((o) => ({ id: o.id, needs: [...o.needs], reward: { ...o.reward } })),
    nextOrderId: s.nextOrderId,
    delivered: s.delivered,
    chests: s.chests.map((c) => ({ ...c })),
    merges: s.merges,
  };
}
