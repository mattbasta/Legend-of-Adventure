import type { SpectatorConnection } from "./clientConnection.ts";
import { Player } from "./entities/player.ts";
import { findEntity } from "./regions.ts";
import { CloseCode } from "./shared/closeCodes.ts";
import type { ServerMessage } from "./shared/messages.ts";
import { PROTOCOL_VERSION } from "./shared/protocolVersion.ts";
import type { Viewer } from "./viewer.ts";

/**
 * Somebody watching a player from outside the game, for as long as that player
 * is in it. It follows the player, not a region, and is not an entity: nobody
 * in the game can tell that it is there.
 *
 * Any text it sends ends the connection. The page never says anything.
 */
export class Spectator implements Viewer {
  private readonly connection: SpectatorConnection;
  /** Null when there is nobody to watch, or not any more. */
  private player: Player | null = null;

  constructor(connection: SpectatorConnection, eid: string) {
    this.connection = connection;
    const refuse = () =>
      this.end(CloseCode.notAllowed, "Spectators can only watch.");
    connection.listen({
      message: refuse,
      rejected: refuse,
      close: () => this.lookAway(),
    });

    const player = findEntity(eid);
    if (!(player instanceof Player)) {
      this.end(
        CloseCode.noSuchPlayer,
        "There is no such player. They may have left the game.",
      );
      return;
    }
    this.player = player;
    this.see({ type: "hello", version: PROTOCOL_VERSION });
    player.watch(this);
  }

  see(message: ServerMessage): void {
    this.connection.send(message);
  }

  playerLeft(): void {
    this.end(CloseCode.playerLeft, "The player has left the game.");
  }

  private end(code: number, reason: string): void {
    this.lookAway();
    this.connection.close(code, reason);
  }

  private lookAway(): void {
    this.player?.unwatch(this);
    this.player = null;
  }
}
