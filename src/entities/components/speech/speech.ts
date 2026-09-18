import { EventType } from "../../../events.ts";
import type { Animat } from "../../animat.ts";

/**
 * Talking, in the outbound direction only.
 *
 * Split by direction because that is how the game actually works: zombies
 * emit text on a timer but neither hear nor understand it, while people hold
 * up their end of a conversation. This is the half everything with a voice
 * has; `ConversationalSpeech` adds the other.
 */
export class Speech {
  protected readonly self: Animat;

  constructor(self: Animat) {
    this.self = self;
  }

  /**
   * Nametags are server-authored, so the markup here is ours rather than the
   * speaker's. The client sanitizes chat against an allowlist regardless
   * (src/client/sanitize.ts), which is what keeps a player-set name from
   * becoming an injection once `/nam` lands.
   */
  say(message: string): void {
    const nametag = this.self.nametag;
    const body =
      nametag === null
        ? message
        : `<span class="nametag">${nametag}:</span> ${message}`;
    this.self.emit(EventType.CHAT, `${this.self.x} ${this.self.y}\n${body}`);
  }
}
