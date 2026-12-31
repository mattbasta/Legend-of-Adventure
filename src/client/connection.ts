import { FIRST_FINAL_CODE } from "../shared/closeCodes.ts";

/** Close codes the server gives a reason with; see `src/server/index.ts`. */
const GOING_AWAY = 1001;
const TRY_AGAIN_LATER = 1013;

const FIRST_DELAY_MS = 1_000;
const MAX_DELAY_MS = 15_000;

/**
 * How long to wait before the next try, where `attempt` counts the tries that
 * have failed since we were last connected. Up to half of the wait is random,
 * so that a restart does not bring every player back in the same instant.
 */
export function reconnectDelay(attempt: number, random: number): number {
  const ceiling = Math.min(FIRST_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
  return ceiling / 2 + (random * ceiling) / 2;
}

/**
 * What to tell the player. A failed try only says that nobody answered, so it
 * leaves an explanation we already have in place.
 */
export function describeOutage(code: number, previous: string | null): string {
  switch (code) {
    case GOING_AWAY:
      return "The server is restarting. Reconnecting…";
    case TRY_AGAIN_LATER:
      return "The server is full. Trying again…";
    default:
      return previous ?? "Cannot reach the server. Reconnecting…";
  }
}

export interface Transport {
  isOpen(): boolean;
  send(data: string): void;
}

export interface TransportHandlers {
  message(data: string): void;
  /** Called exactly once, also when the connection never opened. */
  close(code: number, reason: string): void;
}

export interface ConnectionOptions {
  open(handlers: TransportHandlers): Transport;
  schedule(callback: () => void, ms: number): void;
  random(): number;

  onConnected(): void;
  onMessage(data: string): void;
  /** We were connected, and whatever the server told us no longer holds. */
  onDisconnected(): void;
  /** We are not connected and will try again. Called for every failed try. */
  onWaiting(outage: string): void;
  /** The server has said that there is no point in trying again, and why. */
  onEnded(reason: string): void;
}

/**
 * Keeps a connection to the server, opening a new one whenever it closes, until
 * the server says not to.
 *
 * It counts as connected once the server has said something. A full server
 * accepts the socket and then closes it, so an open socket proves nothing, and
 * starting the backoff over for each one would hammer a server that is full.
 *
 * This is separate from comm.ts, which opens the websocket on import, so that
 * it can be tested without a browser.
 */
export class Connection {
  private readonly options: ConnectionOptions;
  private transport: Transport | null = null;
  private connected = false;
  private failures = 0;
  private outage: string | null = null;

  constructor(options: ConnectionOptions) {
    this.options = options;
  }

  open(): void {
    this.transport = this.options.open({
      message: (data) => this.handleMessage(data),
      close: (code, reason) => this.handleClose(code, reason),
    });
  }

  /** Returns whether the message was sent; without a connection it is lost. */
  send(data: string): boolean {
    if (!this.connected || !this.transport?.isOpen()) return false;
    this.transport.send(data);
    return true;
  }

  isConnected(): boolean {
    return this.connected;
  }

  private handleMessage(data: string): void {
    if (!this.connected) {
      this.connected = true;
      this.failures = 0;
      this.outage = null;
      this.options.onConnected();
    }
    this.options.onMessage(data);
  }

  private handleClose(code: number, reason: string): void {
    this.transport = null;
    if (this.connected) {
      this.connected = false;
      this.options.onDisconnected();
    }

    if (code >= FIRST_FINAL_CODE) {
      this.options.onEnded(reason);
      return;
    }

    this.outage = describeOutage(code, this.outage);
    this.options.onWaiting(this.outage);

    const delay = reconnectDelay(this.failures, this.options.random());
    this.failures += 1;
    this.options.schedule(() => this.open(), delay);
  }
}
