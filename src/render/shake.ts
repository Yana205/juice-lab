/**
 * Screen shake. Each hit sets an amplitude in pixels that decays exponentially.
 * The offset comes from summed sines (smooth, direction changes every frame or two)
 * instead of white noise, which reads as jitter rather than impact.
 * Runs on real time so it keeps moving during hit-stop.
 */
export class Shake {
  x = 0;
  y = 0;
  rot = 0;
  private amp = 0;
  private t = 0;

  add(ampPx: number): void {
    this.amp = Math.max(this.amp, ampPx);
  }

  update(dtMs: number): void {
    if (this.amp < 0.05) {
      this.amp = 0;
      this.x = this.y = this.rot = 0;
      return;
    }
    this.t += dtMs / 1000;
    const t = this.t;
    this.x = this.amp * (Math.sin(t * 97.3) * 0.6 + Math.sin(t * 53.1 + 1.3) * 0.4);
    this.y = this.amp * (Math.sin(t * 89.7 + 0.7) * 0.6 + Math.sin(t * 61.9 + 2.1) * 0.4);
    this.rot = this.amp * 0.0006 * Math.sin(t * 71.0);
    // Half life of about 80 ms.
    this.amp *= Math.exp((-dtMs / 1000) * 8.5);
  }
}
