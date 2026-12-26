/**
 * Reward moment timing, as data. The sequence player, the Breakdown page chart and
 * the README table all read this one function, so the docs cannot drift from the game.
 * All times are milliseconds of sequence time, measured from the tap on the chest.
 * (Hit-stop pauses sequence time, so on screen everything after the pop lands
 * hitStopMs later.)
 */
import type { JuiceConfig, LayerKey } from './juice';

export type CueId =
  | 'anticipation'
  | 'crouch'
  | 'pop'
  | 'hitStop'
  | 'flash'
  | 'shake'
  | 'rays'
  | 'burst'
  | 'coinFly'
  | 'counter'
  | 'reveal'
  | 'hold'
  | 'outro';

export interface Cue {
  id: CueId;
  label: string;
  /** Start in ms. */
  start: number;
  /** Duration in ms. */
  dur: number;
  /** Juice layer that owns this cue, if it can be switched off. */
  layer?: LayerKey;
}

export interface RewardTimeline {
  cues: Cue[];
  /** Total length in ms. */
  total: number;
  get(id: CueId): Cue | undefined;
}

export function buildRewardTimeline(juice: JuiceConfig): RewardTimeline {
  const L = juice.layers;
  const cues: Cue[] = [];
  const add = (id: CueId, label: string, start: number, dur: number, layer?: LayerKey) =>
    cues.push({ id, label, start: Math.round(start), dur: Math.round(dur), layer });

  // 1. Build up. Without anticipation the chest opens almost at once.
  if (L.anticipation) {
    add('anticipation', 'Rattle, amplitude and pitch rising', 0, 620, 'anticipation');
    add('crouch', 'Crouch (squash) before the jump', 620, 110, 'anticipation');
  }

  // 2. The pop: everything lands on the same frame so it reads as one hit.
  const pop = L.anticipation ? 730 : 80;
  add('pop', 'Lid opens, chest stretches', pop, 260);
  if (L.hitStop && juice.hitStopMs > 0) add('hitStop', 'Hit-stop freeze', pop, juice.hitStopMs, 'hitStop');
  if (L.flash) add('flash', 'White flash', pop, 160, 'flash');
  if (L.screenShake && juice.shakeAmp > 0) add('shake', 'Screen shake decay', pop, 380, 'screenShake');
  if (L.glowRays) add('rays', 'God rays fade in and spin', pop, 320, 'glowRays');

  // 3. Coins: burst out, hang, then get pulled to the wallet one by one.
  const hasCoins = L.particles && juice.particleCount > 0;
  const scatter = 520;
  if (hasCoins) add('burst', 'Coin burst (ballistic)', pop, scatter, 'particles');
  let coinsDone = pop + 200;
  if (hasCoins && L.coinFly) {
    const fly = 520 + Math.min(400, juice.particleCount * 6);
    add('coinFly', 'Coins fly to wallet, staggered', pop + scatter, fly, 'coinFly');
    coinsDone = pop + scatter + fly;
    if (L.counterTick) add('counter', 'Counter ticks per coin', pop + scatter + 300, fly - 300, 'counterTick');
  } else if (L.counterTick) {
    add('counter', 'Counter eases up', pop + 150, 700, 'counterTick');
    coinsDone = pop + 850;
  }

  // 4. Item reveal overlaps the coin flight so the eye always has something new.
  const revealStart = pop + 370;
  const revealDur = L.dissolve ? 750 : 220;
  add('reveal', L.dissolve ? 'Item dissolves in (noise + edge glow)' : 'Item appears', revealStart, revealDur, L.dissolve ? 'dissolve' : undefined);

  // 5. Let it breathe, then hand the item to the board.
  const holdStart = Math.max(coinsDone, revealStart + revealDur);
  add('hold', 'Hold: player reads the reward', holdStart, 450);
  add('outro', 'Item flies to the board, overlay fades', holdStart + 450, 480);

  const total = holdStart + 450 + 480;
  return { cues, total, get: (id) => cues.find((c) => c.id === id) };
}
