export interface FrameLoopOptions {
  requestFrame(callback: (now: number) => void): number;
  cancelFrame(frame: number): void;

  /** Brings the game up to `now`. This may stop the loop. */
  update(now: number): void;
  /** Paints the game as `update` left it. */
  draw(now: number): void;
}

/**
 * Updates the game and then draws it, in that order, once per frame.
 *
 * Both belong to one callback: with one each, whichever asked for its frame
 * first goes first, and what is drawn can be out of date when it is shown.
 */
export class FrameLoop {
  private readonly options: FrameLoopOptions;
  private frame: number | null = null;

  constructor(options: FrameLoopOptions) {
    this.options = options;
  }

  get running(): boolean {
    return this.frame !== null;
  }

  start(): void {
    if (this.running) return;
    this.requestFrame();
  }

  stop(): void {
    if (this.frame === null) return;
    this.options.cancelFrame(this.frame);
    this.frame = null;
  }

  private requestFrame(): void {
    this.frame = this.options.requestFrame((now) => this.onFrame(now));
  }

  private onFrame(now: number): void {
    this.requestFrame();
    this.options.update(now);
    if (this.running) this.options.draw(now);
  }
}
