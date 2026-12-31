/**
 * Where the page at `pagePath` connects to: `/socket` for the game, and
 * `/socket/spectate/EID` for `/spectate/EID`. See `src/server/index.ts`.
 */
export const socketPath = (pagePath: string): string =>
  /^\/spectate\/[^/]+$/.test(pagePath) ? `/socket${pagePath}` : "/socket";
