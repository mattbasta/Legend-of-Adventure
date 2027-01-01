export const between = (
  [least, most]: readonly [least: number, most: number],
  random: () => number = Math.random,
) => least + random() * (most - least);

export interface NowAndThenOptions<Thing> {
  happen(thing: Thing): void;
  /** Runs something later, unless the function that this returns is called. */
  schedule(callback: () => void, ms: number): () => void;
  random(): number;
}

/** Makes things happen every now and then, each in its own time. */
export class NowAndThen<
  Thing extends { every: readonly [least: number, most: number] },
> {
  private readonly options: NowAndThenOptions<Thing>;
  private readonly cancels = new Map<Thing, () => void>();

  constructor(options: NowAndThenOptions<Thing>) {
    this.options = options;
  }

  /** From now on it is these things, and no longer those from before. */
  start(things: Iterable<Thing>): void {
    for (const cancel of this.cancels.values()) cancel();
    this.cancels.clear();
    for (const thing of things) this.wait(thing);
  }

  private wait(thing: Thing): void {
    const { happen, schedule, random } = this.options;
    const ms = between(thing.every, random) * 1000;
    this.cancels.set(
      thing,
      schedule(() => {
        this.wait(thing);
        happen(thing);
      }, ms),
    );
  }
}
