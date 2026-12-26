/** App entry: wires the core, the stage and the DOM UI together. */
import { EventBus } from './core/events';
import { Game, type GameEvents } from './core/game';
import { deserialize, serialize } from './core/save';
import { Stage } from './render/stage';
import { buildBreakdown } from './ui/breakdown';
import { buildPanel } from './ui/panel';
import { JuiceStore } from './ui/store';
import './ui/style.css';

const SAVE_KEY = 'juice-lab:save:v1';

function loadSave() {
  try {
    return deserialize(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

async function boot(): Promise<void> {
  const store = new JuiceStore();
  const bus = new EventBus<GameEvents>();
  const game = new Game(bus, loadSave() ?? Game.newState(Date.now() >>> 0));

  // Save after anything that changes state. The core just hands us a string.
  let dirty = false;
  const save = () => {
    dirty = false;
    try {
      localStorage.setItem(SAVE_KEY, serialize(game.state));
    } catch {
      // No storage (private mode): play on without saving.
    }
  };
  const types: (keyof GameEvents)[] = ['spawned', 'moved', 'swapped', 'merged', 'energy', 'orderDelivered', 'chestQueued', 'chestOpened', 'reset'];
  for (const t of types) bus.on(t, () => (dirty = true));
  window.setInterval(() => dirty && save(), 800);
  window.addEventListener('pagehide', save);

  const stage = await Stage.create({
    host: document.getElementById('stage')!,
    game,
    juice: () => store.config,
    // ?prewarm=0 skips the shader warm-up, to measure the first-open hitch it removes.
    prewarm: new URLSearchParams(location.search).get('prewarm') !== '0',
  });

  // First-run coaching line: goes away after the first merge, and stays away.
  const coach = document.getElementById('coach')!;
  if (game.state.merges > 0) coach.remove();
  else bus.on('merged', () => coach.classList.add('done'));

  // Panel: docked on desktop, closed by default on small screens.
  const panelBtn = document.getElementById('btn-panel')!;
  const setPanel = (open: boolean) => {
    document.body.classList.toggle('panel-closed', !open);
    panelBtn.classList.toggle('is-on', open);
  };
  setPanel(window.innerWidth > 860);
  panelBtn.addEventListener('click', () => setPanel(document.body.classList.contains('panel-closed')));
  buildPanel(document.getElementById('panel')!, store, stage, {
    newGame: () => game.load(Game.newState(Date.now() >>> 0)),
  });

  // Master switch: the same game with every layer of juice off.
  const juiceBtn = document.getElementById('btn-juice')!;
  juiceBtn.addEventListener('click', () => {
    stage.bypass = !stage.bypass;
    juiceBtn.classList.toggle('is-on', !stage.bypass);
    juiceBtn.textContent = stage.bypass ? 'Juice: off' : 'Juice: on';
  });

  // Tabs
  const pages = {
    play: document.getElementById('page-play')!,
    breakdown: document.getElementById('page-breakdown')!,
  };
  const breakdown = buildBreakdown(pages.breakdown, store, stage);
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tab')];
  const show = (name: keyof typeof pages) => {
    for (const tab of tabs) tab.classList.toggle('is-active', tab.dataset.tab === name);
    pages.play.hidden = name !== 'play';
    pages.breakdown.hidden = name !== 'breakdown';
    stage.setPaused(name !== 'play');
    breakdown.setActive(name === 'breakdown');
    document.querySelector<HTMLElement>('.actions')!.style.visibility = name === 'play' ? 'visible' : 'hidden';
  };
  for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.tab as keyof typeof pages));
  if (location.hash === '#breakdown') show('breakdown');

  // Handy for the build report and for poking around in the console.
  (window as unknown as { juiceLab: unknown }).juiceLab = { stage, game, store, report: () => stage.report() };
}

void boot();
