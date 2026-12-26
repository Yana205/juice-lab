/**
 * Playable-ad style entry: a scripted 15 to 30 second loop of the reward moment.
 *   1. Board with one obvious merge, a pointer shows the drag.
 *   2. The merge completes the order, the chest arrives.
 *   3. Tap the chest: the full reward sequence.
 *   4. End card with a call to action.
 * If the player does nothing, each step plays itself after a few seconds, so the
 * whole flow always finishes. Built into one self-contained HTML file with
 * `npm run build:playable` (no network requests at runtime).
 */
import { EventBus } from './core/events';
import { Game, type GameEvents, type GameState } from './core/game';
import { cloneJuice, PRESETS } from './core/juice';
import { Stage } from './render/stage';
import './ui/playable.css';

/** Where the call to action goes. Ad networks replace this with their own click API. */
const CTA_URL = 'https://yana205.github.io/juice-lab/';
const FROM = 12; // cell of the item the pointer drags
const TO = 13; // its match

function scriptedState(): GameState {
  const s = Game.newState(2024);
  s.cells.fill(0);
  s.cells[FROM] = 2;
  s.cells[TO] = 2;
  for (const [cell, tier] of [[1, 1], [8, 4], [16, 1], [21, 3], [24, 5], [27, 1]]) s.cells[cell] = tier;
  // The merge above makes a tier 3, which is exactly what order 0 wants.
  s.orders[0] = { id: 9001, needs: [3, 3], reward: { coins: 250, energy: 5, bonusTier: 4 } };
  s.orders[1] = { id: 9002, needs: [6], reward: { coins: 600, energy: 8, bonusTier: 4 } };
  s.nextOrderId = 9003;
  return s;
}

function openCta(): void {
  const w = window as unknown as {
    mraid?: { open: (url: string) => void };
    FbPlayableAd?: { onCTAClick: () => void };
    ExitApi?: { exit: () => void };
  };
  // Use the ad container's click API when there is one, else a plain link.
  if (w.mraid?.open) w.mraid.open(CTA_URL);
  else if (w.FbPlayableAd?.onCTAClick) w.FbPlayableAd.onCTAClick();
  else if (w.ExitApi?.exit) w.ExitApi.exit();
  else window.open(CTA_URL, '_blank', 'noopener');
}

async function boot(): Promise<void> {
  const juice = cloneJuice(PRESETS['Casual mobile']);
  const bus = new EventBus<GameEvents>();
  const game = new Game(bus, scriptedState());
  const stage = await Stage.create({ host: document.getElementById('stage')!, game, juice: () => juice });
  stage.inputMode = 'board';

  const hint = document.getElementById('hint')!;
  const endcard = document.getElementById('endcard')!;
  let timers: number[] = [];
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
  const clearTimers = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers = [];
  };

  const placeHint = () => {
    const a = stage.board.cellCenter(FROM);
    const b = stage.board.cellCenter(TO);
    hint.style.setProperty('--x0', `${a.x}px`);
    hint.style.setProperty('--y0', `${a.y}px`);
    hint.style.setProperty('--x1', `${b.x}px`);
    hint.style.setProperty('--y1', `${b.y}px`);
  };
  window.addEventListener('resize', () => window.setTimeout(placeHint, 50));

  const start = () => {
    clearTimers();
    endcard.hidden = true;
    stage.inputMode = 'board';
    placeHint();
    later(500, () => hint.classList.add('on'));
    // Nobody home: do the merge for them.
    later(7000, () => {
      if (game.state.cells[FROM] === 2 && game.state.cells[TO] === 2) game.move(FROM, TO);
    });
    // The player rearranged things and got stuck: reset the board and do the merge.
    later(15000, () => {
      if (game.state.delivered > 0) return;
      game.load(scriptedState());
      game.move(FROM, TO);
    });
  };

  bus.on('merged', () => {
    const order = game.state.orders[0];
    if (!game.findDeliveryCells(order)) return;
    hint.classList.remove('on');
    // The order is complete: hand it in after a beat so the merge pop can land.
    stage.inputMode = 'none';
    later(650, () => game.deliver(order.id));
  });
  bus.on('chestQueued', () => {
    clearTimers();
    // Auto-open if the chest is ignored.
    later(4500, () => stage.reward.tap());
  });
  bus.on('chestOpened', () => clearTimers());
  const onDone = stage.reward.onDone;
  stage.reward.onDone = () => {
    onDone?.();
    later(500, () => (endcard.hidden = false));
  };

  document.getElementById('cta')!.addEventListener('click', openCta);
  document.getElementById('again')!.addEventListener('click', () => {
    game.load(scriptedState());
    start();
  });
  start();
  (window as unknown as { juiceLab: unknown }).juiceLab = { stage, game, report: () => stage.report() };
}

void boot();
