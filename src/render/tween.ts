/**
 * Minimal tween runner: a tween is a duration, an easing and an update callback
 * that receives eased progress. No property reflection, no allocations per frame.
 */
import type { EasingFn } from '../core/easing';

export interface Tween {
  elapsed: number;
  delay: number;
  dur: number;
  ease: EasingFn;
  update: (k: number) => void;
  done?: () => void;
  dead: boolean;
}

export interface TweenOpts {
  dur: number;
  delay?: number;
  ease?: EasingFn;
  update: (k: number) => void;
  done?: () => void;
}

const linear: EasingFn = (t) => t;

export class Tweens {
  private list: Tween[] = [];

  add(o: TweenOpts): Tween {
    const tw: Tween = {
      elapsed: 0,
      delay: o.delay ?? 0,
      dur: Math.max(1, o.dur),
      ease: o.ease ?? linear,
      update: o.update,
      done: o.done,
      dead: false,
    };
    this.list.push(tw);
    return tw;
  }

  /** Fire a callback after a delay (in tween time, so it respects slow motion and hit-stop). */
  wait(ms: number, fn: () => void): Tween {
    return this.add({ dur: 1, delay: ms, update: () => {}, done: fn });
  }

  cancel(tw: Tween | undefined | null): void {
    if (tw) tw.dead = true;
  }

  update(dtMs: number): void {
    const list = this.list;
    // Index loop: tweens added during an update run on the next frame's pass too.
    for (let i = 0; i < list.length; i++) {
      const tw = list[i];
      if (tw.dead) continue;
      let dt = dtMs;
      if (tw.delay > 0) {
        tw.delay -= dt;
        if (tw.delay > 0) continue;
        dt = -tw.delay;
        tw.delay = 0;
      }
      tw.elapsed += dt;
      const k = Math.min(1, tw.elapsed / tw.dur);
      tw.update(tw.ease(k));
      if (k >= 1) {
        tw.dead = true;
        tw.done?.();
      }
    }
    // Compact in place.
    let w = 0;
    for (let i = 0; i < list.length; i++) if (!list[i].dead) list[w++] = list[i];
    list.length = w;
  }

  get count(): number {
    return this.list.length;
  }
}
