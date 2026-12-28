import type { HeardEvent } from "../../types.ts";
import { Speech } from "./speech.ts";

/**
 * Talking in both directions — what people get.
 *
 * Python's NPCs genuinely conversed: `NPC` inherited `MarkovBot`, and
 * `on_chat` fed what a player said into a markov chain to produce a reply.
 * The otto port replaced that with ten canned phrases and the TypeScript port
 * inherits the reduction, so this is a seam with nothing behind it yet.
 *
 * The canned phrases are idle chatter rather than replies, so they are not
 * here: `Person` draws and schedules them. Genuine conversation is a documented
 * parity gap — see docs/entity-system.md. The modern answer is a model behind
 * an OpenAI-compatible endpoint, which would land here without anything else
 * moving, but a tick-based server cannot block on a round trip and player text
 * would be reaching a model.
 */
export class ConversationalSpeech extends Speech {
  hear(_events: readonly HeardEvent[]): void {
    // Deliberately silent for now.
  }
}
