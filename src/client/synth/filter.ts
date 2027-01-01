/** A state variable filter, which stays stable whatever it is set to. */
export class Filter {
  /** What is below the cutoff. */
  low = 0;
  /** What is around it: the less damping, the more and the narrower. */
  band = 0;
  private lowState = 0;
  private bandState = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;

  /** Takes the cutoff in turns per sample. */
  tune(cutoff: number, damping: number): void {
    const g = Math.tan(Math.PI * Math.min(Math.max(cutoff, 0.0005), 0.45));
    this.a1 = 1 / (1 + g * (g + damping));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  run(sample: number): void {
    const rest = sample - this.lowState;
    this.band = this.a1 * this.bandState + this.a2 * rest;
    this.low = this.lowState + this.a2 * this.bandState + this.a3 * rest;
    this.bandState = 2 * this.band - this.bandState;
    this.lowState = 2 * this.low - this.lowState;
  }
}
