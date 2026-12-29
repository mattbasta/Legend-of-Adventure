/**
 * What a client calls its own player, and the server too when it tells a client
 * about it. Everybody else goes by their eid.
 *
 * In a file of its own, since the client needs it at runtime and importing it
 * from messages.ts would put all of Zod in the bundle.
 */
export const LOCAL_EID = "local";
