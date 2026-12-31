export interface TakesOptions<Name, Take> {
  render(name: Name): Take;
  /** Runs something once there is nothing better to do. */
  whenIdle(callback: () => void): void;
}

/**
 * Keeps one rendered take of each sound ready, for no two to be the same and none
 * to come late: the next is made after the last has been used. A sound that plays
 * twice in quick succession is rendered on the spot.
 */
export class Takes<Name, Take> {
  private readonly options: TakesOptions<Name, Take>;
  private readonly ready = new Map<Name, Take>();
  private readonly wanted = new Set<Name>();
  private isWaiting = false;

  constructor(options: TakesOptions<Name, Take>) {
    this.options = options;
  }

  /** Throws away what there is of these sounds, and makes new takes. */
  prepare(names: Iterable<Name>): void {
    for (const name of names) {
      this.ready.delete(name);
      this.wanted.add(name);
    }
    this.renderLater();
  }

  take(name: Name): Take {
    const take = this.ready.get(name) ?? this.options.render(name);
    this.prepare([name]);
    return take;
  }

  /** One at a time, so that none of them holds up a frame for long. */
  private renderLater(): void {
    if (this.isWaiting || !this.wanted.size) return;
    this.isWaiting = true;
    this.options.whenIdle(() => {
      this.isWaiting = false;
      const [name] = this.wanted;
      if (name !== undefined) {
        this.wanted.delete(name);
        this.ready.set(name, this.options.render(name));
      }
      this.renderLater();
    });
  }
}
