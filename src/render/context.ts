/** What every view needs from the stage. Passed in, so views never reach for globals. */
import type { Container, Texture, TextureSource } from 'pixi.js';
import type { Sfx } from '../audio/sfx';
import type { Game } from '../core/game';
import type { JuiceConfig } from '../core/juice';
import type { Layout } from '../core/layout';
import type { Particles } from './particles';
import type { Shake } from './shake';
import type { Tweens } from './tween';

export interface StageCtx {
  game: Game;
  /** The effective juice config (the Flat preset while "compare" is held). Read it live. */
  juice: JuiceConfig;
  layout: Layout;
  tweens: Tweens;
  particles: Particles;
  shake: Shake;
  sfx: Sfx;
  atlasSource: TextureSource;
  tex(name: string): Texture;
  /** Freeze game time for a few milliseconds (no-op when the layer is off). */
  hitStop(ms: number): void;
  layers: {
    board: Container;
    drag: Container;
    hud: Container;
    overlay: Container;
    top: Container;
  };
}
