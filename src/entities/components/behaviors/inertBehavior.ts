import { BaseBehavior } from "./baseBehavior.ts";

/**
 * Decides nothing. The player's behavior: it moves and it bleeds, but every
 * decision arrives over a socket.
 */
export class InertBehavior extends BaseBehavior {
  override decide(): void {}
}
