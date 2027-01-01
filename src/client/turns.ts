const MOST_AT_ONCE = 2;

interface Speaker<Line> {
  distance: number;
  line: Line;
}

/**
 * Who of all that talk can be heard: two at once, the nearest first. Nobody talks
 * over themselves.
 */
export class Turns<Line> {
  private readonly stop: (line: Line) => void;
  private readonly speakers = new Map<string, Speaker<Line>>();

  constructor(stop: (line: Line) => void) {
    this.stop = stop;
  }

  /** `begin` is called if it is their turn, and has to say when it is `done`. */
  take(eid: string, distance: number, begin: () => Line | null): void {
    this.silence(eid);
    if (this.speakers.size >= MOST_AT_ONCE) {
      const [farthest] = [...this.speakers].sort(
        ([, a], [, b]) => b.distance - a.distance,
      );
      if (farthest![1].distance <= distance) return;
      this.silence(farthest![0]);
    }
    const line = begin();
    if (line !== null) this.speakers.set(eid, { distance, line });
  }

  /** A line that was cut off is no longer that of whoever said it. */
  done(eid: string, line: Line): void {
    if (this.speakers.get(eid)?.line === line) this.speakers.delete(eid);
  }

  silence(eid: string): void {
    const speaker = this.speakers.get(eid);
    if (!speaker) return;
    this.speakers.delete(eid);
    this.stop(speaker.line);
  }

  silenceAll(): void {
    for (const eid of this.speakers.keys()) this.silence(eid);
  }
}
