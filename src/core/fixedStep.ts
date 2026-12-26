/**
 * Fixed timestep accumulator. Simulation always advances in equal steps no matter
 * the display refresh rate, and the leftover fraction (alpha) is returned so the
 * renderer can interpolate between the last two simulated states.
 */
export class FixedStepper {
  private acc = 0;

  constructor(
    readonly stepMs: number = 1000 / 60,
    readonly maxSteps: number = 5,
  ) {}

  /** Runs `step` zero or more times, returns interpolation alpha in [0, 1). */
  advance(dtMs: number, step: (stepMs: number) => void): number {
    this.acc += dtMs;
    let steps = 0;
    while (this.acc >= this.stepMs) {
      if (steps < this.maxSteps) step(this.stepMs);
      // Past maxSteps we drop time instead of spiralling (tab was in the background).
      this.acc -= this.stepMs;
      steps++;
    }
    return this.acc / this.stepMs;
  }

  reset(): void {
    this.acc = 0;
  }
}
