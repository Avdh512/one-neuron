/**
 * Accumulator that converts real frame time into fixed simulation steps.
 * Pausing forces zero steps per tick; speed changes scale how many steps are
 * requested without changing the fixed physics timestep.
 */
export class SimulationClock {
  readonly dt: number;
  speed = 1;
  paused = false;
  accumulator = 0;
  maxStepsPerTick: number;
  private maxRealDt: number;

  constructor(dt = 1 / 60, maxStepsPerTick = 240, maxRealDt = 0.1) {
    this.dt = dt;
    this.maxStepsPerTick = maxStepsPerTick;
    this.maxRealDt = maxRealDt;
  }

  tick(realDt: number): number {
    if (this.paused) return 0;
    const capped = Math.min(Math.max(realDt, 0), this.maxRealDt);
    this.accumulator += capped * this.speed;
    let steps = Math.floor(this.accumulator / this.dt + 1e-9);
    this.accumulator -= steps * this.dt;
    if (this.accumulator < 0) this.accumulator = 0;
    if (steps > this.maxStepsPerTick) {
      steps = this.maxStepsPerTick;
      this.accumulator = 0;
    }
    return steps;
  }

  resetAccumulator(): void {
    this.accumulator = 0;
  }
}
