import { z } from "zod";

import { EntityType } from "./entityType.ts";
import { RegionType } from "./regionType.ts";
import { WORLD_SOUNDS } from "./worldSounds.ts";

/**
 * Everything the server and its clients say to each other.
 *
 * The schemas are the definition, and the types are inferred from them. Which
 * message is sent when, and by whom, is in docs/protocol.md.
 *
 * The browser client imports only types from here (`import type`), so that Zod
 * stays out of its bundle. What it needs at runtime has files of its own.
 */

/** Everything walks in eight directions, at one speed. */
const axis = z.literal([-1, 0, 1]);
const heading = z.tuple([axis, axis]);
/** One of the eight directions, or neither way at all. */
export type Heading = z.infer<typeof heading>;

const eid = z.string();
/** Whoever a message comes from. Null is nobody, whom everyone hears. */
const origin = eid.nullable();

// ----- what messages are about -------------------------------------------

const point = z.object({ x: z.number(), y: z.number() });

/** How it talks: see `Voice` in `voices.ts`. */
const voice = z.object({
  pitch: z.number(),
  length: z.number().exactOptional(),
  grit: z.number().exactOptional(),
  level: z.number().exactOptional(),
});

/** Everything about an entity that can change, all of it optional. */
const entityChanges = z.object({
  x: z.number().exactOptional(),
  y: z.number().exactOptional(),
  width: z.number().exactOptional(),
  height: z.number().exactOptional(),
  /** The way it is going, which is `[0, 0]` when it stands still. */
  velocity: heading.exactOptional(),
  /** The way it is looking. */
  direction: heading.exactOptional(),

  /** Which of the client's sets of defaults to start from. */
  proto: z.enum(["avatar", "animal", "item", "chest"]).exactOptional(),
  image: z.string().exactOptional(),
  /** Items only. */
  code: z.string().exactOptional(),
  /** In tiles per millisecond. */
  speed: z.number().exactOptional(),
  nametag: z.string().exactOptional(),
  /** Said once, on meeting it. Whoever has none does not talk. */
  voice: voice.exactOptional(),
  /** An animation that goes on for as long as this is set. */
  movement: z
    .enum(["itemHover", "sheepBounce", "shake"])
    .nullable()
    .exactOptional(),
  /** The part of the image to draw, in pixels. */
  clip: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
    })
    .exactOptional(),
  /** Where it came from. Only said of an item that is landing right now. */
  from: point.exactOptional(),
});
export type EntityChanges = z.infer<typeof entityChanges>;

/** All a client needs to draw an entity it has not heard of before. */
const entityRecord = entityChanges.extend({
  eid,
  type: z.enum(EntityType),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type EntityRecord = z.infer<typeof entityRecord>;

const levelData = z.object({
  /** The region's coordinates. */
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  /** Whether walking off the edge leads to the region next door. */
  can_slide: z.boolean(),
  /** What kind of place it is, which decides what it sounds like. */
  kind: z.enum(RegionType),
  tileset: z.string(),
  /** Tiles, by row and then by column, as is the hitmap. */
  level: z.array(z.array(z.number())),
  hitmap: z.array(z.array(z.literal([0, 1]))),
  portals: z.array(
    z.object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
      target: z.string(),
    }),
  ),
});
export type LevelData = z.infer<typeof levelData>;

const inventorySlot = z.object({ code: z.string(), count: z.number() });
export type InventorySlot = z.infer<typeof inventorySlot>;

const particleMacro = z.enum([
  "bloodspatter",
  "eatfood",
  "zombiesquish",
  "deathwakersquish",
  "godmode",
  "deathflake",
]);
export type ParticleMacro = z.infer<typeof particleMacro>;

// ----- from the server, about the region ----------------------------------

const entityAdded = z.object({
  type: z.literal("entityAdded"),
  origin,
  entity: entityRecord,
});

/** The rest of these four are about their origin, so there always is one. */
const entityUpdated = z.object({
  type: z.literal("entityUpdated"),
  origin: eid,
  changes: entityChanges,
});

/** `/epu` at work, which sets any property at all, but only to strings. */
const entityOverridden = z.object({
  type: z.literal("entityOverridden"),
  origin: eid,
  key: z.string(),
  value: z.string(),
});

/** An `entityRemoved` follows. */
const entityDied = z.object({ type: z.literal("entityDied"), origin: eid });

const entityRemoved = z.object({
  type: z.literal("entityRemoved"),
  origin: eid,
});

/** Speech, said at `x`, `y`. From nobody, it is a word from the server. */
const chat = z.object({
  type: z.literal("chat"),
  origin,
  x: z.number(),
  y: z.number(),
  text: z.string(),
});

const fraction = z.number().min(0).max(1);

const sound = z.object({
  type: z.literal("sound"),
  origin,
  sound: z.enum(WORLD_SOUNDS),
  x: z.number(),
  y: z.number(),
  /** What happened, from 0 to 1, where 0.5 is nothing special. */
  args: z
    .object({
      /** Of what is swung. */
      weight: fraction.exactOptional(),
      /** Of the blow. */
      force: fraction.exactOptional(),
    })
    .exactOptional(),
});

const particles = z.object({
  type: z.literal("particles"),
  origin,
  macro: particleMacro,
  count: z.number(),
  x: z.number(),
  y: z.number(),
  /** The entity they stick to, which `x` and `y` are then relative to. */
  on: eid.nullable(),
});

/** What everybody in a region gets to hear. */
const regionMessage = z.discriminatedUnion("type", [
  entityAdded,
  entityUpdated,
  entityOverridden,
  entityDied,
  entityRemoved,
  chat,
  sound,
  particles,
]);
export type RegionMessage = z.infer<typeof regionMessage>;

// ----- from the server, to one client -------------------------------------

export const serverMessage = z.discriminatedUnion("type", [
  regionMessage,
  /** Always the first. The version is PROTOCOL_VERSION. */
  z.object({ type: z.literal("hello"), version: z.number() }),
  /** Forget every entity, and wait for a `level`. */
  z.object({ type: z.literal("leavingLevel") }),
  z.object({ type: z.literal("level"), level: levelData }),
  /** One entry for each slot. */
  z.object({
    type: z.literal("inventory"),
    slots: z.array(inventorySlot.nullable()),
  }),
  z.object({ type: z.literal("health"), health: z.number() }),
  z.object({ type: z.literal("youDied") }),
  /** A screen effect, until the next one. Null is none. */
  z.object({ type: z.literal("effect"), effect: z.string().nullable() }),
]);
export type ServerMessage = z.infer<typeof serverMessage>;

// ----- from the client ----------------------------------------------------

export const clientMessage = z.discriminatedUnion("type", [
  /**
   * Where we are and where we are going from there. Sent on every turn and
   * stop. Whether that is inside the level is for the player to say, because it
   * depends on the level.
   */
  z.object({
    type: z.literal("move"),
    x: z.number(),
    y: z.number(),
    velocity: heading,
    direction: heading,
  }),
  /**
   * Walks off the edge, into the region at these coordinates. That is where we
   * come in, on the side we are coming from.
   */
  z.object({
    type: z.literal("slide"),
    x: z.number(),
    y: z.number(),
    arrival: point,
  }),
  /** Said out loud, or a slash command, just as it was typed. */
  z.object({ type: z.literal("chat"), text: z.string() }),
  z.object({ type: z.literal("cycle"), to: z.enum(["forward", "back"]) }),
  z.object({ type: z.literal("use"), slot: z.int().nonnegative() }),
  /** Whatever is in the first slot. */
  z.object({ type: z.literal("drop") }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

/** The message of a union with this `type`. */
export type OfType<M extends { type: string }, T extends M["type"]> = Extract<
  M,
  { type: T }
>;
