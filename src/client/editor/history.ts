/** What there is to undo and redo. States are never changed, only replaced. */
export class History<State> {
  private past: State[] = [];
  private future: State[] = [];
  private present: State;

  constructor(present: State) {
    this.present = present;
  }

  get current(): State {
    return this.present;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(state: State): void {
    this.past.push(this.present);
    this.future = [];
    this.present = state;
  }

  undo(): void {
    if (!this.canUndo) return;
    this.future.push(this.present);
    this.present = this.past.pop()!;
  }

  redo(): void {
    if (!this.canRedo) return;
    this.past.push(this.present);
    this.present = this.future.pop()!;
  }
}
