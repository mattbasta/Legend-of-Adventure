/**
 * Why the server closes a spectator's socket, next to the standard codes. The
 * reason that goes with one of these is for the person watching to read.
 */
export const CloseCode = {
  /** Nobody by that eid, or it is not a player. */
  noSuchPlayer: 4000,
  /** There was, until now. */
  playerLeft: 4001,
  /** It said something, while spectators can only watch. */
  notAllowed: 4002,
} as const;

/** Codes from here on up mean that there is no point in trying again. */
export const FIRST_FINAL_CODE = 4000;
