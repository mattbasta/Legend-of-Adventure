/**
 * Counts up with every change to what the server and its clients say to each
 * other. A deploy leaves open pages running the bundle from before it, and this
 * is how such a page notices, and reloads itself.
 *
 * Three things can never change, or it would not find out: that frames from the
 * server are arrays, that the first message is a `hello`, and its `version`.
 *
 * In a file of its own for the same reason as LOCAL_EID.
 */
export const PROTOCOL_VERSION = 6;
