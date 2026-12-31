import { z } from "zod";

import { checkItemCode } from "./entities/item.ts";
import { logger } from "./logger.ts";
import { RegionType, WorldType } from "./terrainGen/constants.ts";
import { EntityType } from "./types.ts";

/**
 * Slash commands typed into chat.
 *
 * Commands only ever see a `CheatTarget`, never the player class, so whatever
 * represents a connected player just has to implement that interface.
 */

/** The slice of a region that `/spn` needs. */
export interface CheatRegion {
  id: string;
  readonly terrain: {
    readonly hitmap: {
      fits(x: number, y: number, w: number, h: number): boolean;
    };
  };
  spawn(type: EntityType, x: number, y: number): unknown;
}

export type TeleportResult = "ok" | "unknown-region" | "out-of-bounds";

/** Everything the commands need from the player who typed them. */
export interface CheatTarget {
  readonly eid: string;
  readonly x: number;
  readonly y: number;
  readonly health: number;
  readonly region: CheatRegion;

  /** Shows a console message to this player only. */
  reply(message: string): void;
  /** Clamps to the maximum; zero or less kills, unless invulnerable. */
  setHealth(health: number): void;
  /** Turning this off must leave the player with some health. */
  setInvulnerable(invulnerable: boolean): void;
  /** Returns the slot the item landed in, or null if there was no room. */
  giveItem(itemCode: string): number | null;
  /** Omitting `regionID` moves within the current region. */
  teleport(x: number, y: number, regionID?: string): TeleportResult;
  rename(name: string): void;
  /** Overrides one client-side entity property, for every observer. */
  overrideProperty(key: string, value: string): void;
  /** Applies a screen effect until it is replaced or cleared. */
  showEffect(effect: string): void;
  clearEffect(): void;
}

interface Command {
  /** Clients render chat as HTML, so `<placeholders>` would vanish. */
  usage: string;
  run(player: CheatTarget, rawArgs: string): void;
}

/**
 * Ties a command's handler to its argument schema. Arguments that do not
 * parse get the schema's complaint and the usage line instead of the handler.
 */
function command<S extends z.ZodType>(definition: {
  usage: string;
  args: S;
  run(player: CheatTarget, args: z.output<S>): void;
}): Command {
  const { usage, args, run } = definition;
  return {
    usage,
    run(player, rawArgs) {
      const parsed = args.safeParse(rawArgs);
      if (!parsed.success) {
        const problem = parsed.error.issues[0]!.message;
        player.reply(`${problem}. Usage: ${usage}`);
        return;
      }
      run(player, parsed.data);
    },
  };
}

/** Splits an argument string into words, for piping into a tuple. */
const words = z
  .string()
  .transform((raw): Array<string | undefined> => raw.split(/\s+/));

const integer = (error: string) =>
  z
    .string({ error })
    .regex(/^[+-]?\d+$/, { error })
    .transform(Number);
const coordinate = z
  .string({ error: "Invalid coordinates" })
  .regex(/^\d+$/, { error: "Invalid coordinates" })
  .transform(Number);

/** A code that names a real item, so that junk never reaches an inventory. */
const itemCode = z.string().refine(
  (code) => {
    try {
      checkItemCode(code);
      return true;
    } catch {
      return false;
    }
  },
  { error: "Invalid item code" },
);

/** `<world>,<type>:<x>:<y>`, with a further `,<type>:<x>:<y>` per level. */
const regionID = z
  .string()
  .regex(
    new RegExp(
      `^(${Object.values(WorldType).join("|")})` +
        `(,(${Object.values(RegionType).join("|")}):-?\\d+:-?\\d+(:\\d+)?)+$`,
    ),
    { error: "Invalid region" },
  );

/**
 * `player` is left out: a region counts any entity of that type as a
 * connected player, so a fake one would stop it from ever being unloaded.
 */
const spawnableTypes = Object.values(EntityType).filter(
  (type) => type !== EntityType.player,
);
const spawnableType = z.enum(spawnableTypes, {
  error: `Unknown entity type. Try one of: ${spawnableTypes.join(", ")}`,
});

/** Where `/spn` tries to put things, nearest first, relative to the player. */
const SPAWN_OFFSETS: ReadonlyArray<[dx: number, dy: number]> = [
  1.5, 2.5, 3.5,
].flatMap((d): Array<[dx: number, dy: number]> => [
  [d, 0],
  [-d, 0],
  [0, d],
  [0, -d],
  [d, d],
  [-d, d],
  [d, -d],
  [-d, -d],
]);

// A Map rather than an object, so "/constructor" is just an unknown command.
const COMMANDS: ReadonlyMap<string, Command> = new Map([
  [
    "help",
    command({
      usage: "/help",
      args: z.string(),
      run(player) {
        const usages = [...COMMANDS]
          .filter(([name]) => name !== "help")
          .map(([, { usage }]) => usage);
        // One message: clients strip line breaks and only keep the last few.
        player.reply(`Commands: ${usages.join(", ")}`);
      },
    }),
  ],
  [
    "get",
    command({
      usage: "/get #health|#eid",
      args: z.enum(["#health", "#eid"], { error: "Unknown property" }),
      run(player, property) {
        // The eid is what /spectate/EID in the address bar asks for.
        player.reply(property === "#eid" ? player.eid : String(player.health));
      },
    }),
  ],
  [
    "hea",
    command({
      usage: "/hea HEALTH",
      args: integer("Invalid health"),
      run(player, health) {
        player.setHealth(health);
        player.reply(`Updating health to ${player.health}`);
      },
    }),
  ],
  [
    "giv",
    command({
      usage: "/giv ITEM_CODE",
      args: itemCode,
      run(player, code) {
        const slot = player.giveItem(code);
        player.reply(
          slot === null ? "Item could not be given" : `Item is in slot ${slot}`,
        );
      },
    }),
  ],
  [
    "loc",
    command({
      usage: "/loc",
      args: z.string(),
      run(player) {
        player.reply(player.region.id);
      },
    }),
  ],
  [
    "tel",
    command({
      usage: "/tel X Y [REGION_ID]",
      args: words
        .pipe(
          z.tuple([coordinate, coordinate, regionID.optional()], {
            error: "Expected coordinates and an optional region",
          }),
        )
        .transform(([x, y, region]) => ({ x, y, region })),
      run(player, { x, y, region }) {
        switch (player.teleport(x, y, region)) {
          case "unknown-region":
            player.reply("No such region");
            return;
          case "out-of-bounds":
            player.reply("Those coordinates are outside the region");
            return;
        }
      },
    }),
  ],
  [
    "nam",
    command({
      usage: "/nam NAME",
      args: z.string().regex(/^[a-zA-Z0-9 ]+$/, { error: "Invalid name" }),
      run(player, name) {
        player.rename(name);
      },
    }),
  ],
  [
    "epu",
    command({
      usage: "/epu KEY VALUE",
      args: words
        .pipe(
          z.tuple(
            [
              z
                .string()
                .regex(/^[a-zA-Z0-9.]+$/, { error: "Invalid entity key" }),
              z
                .string({ error: "Invalid entity value" })
                .regex(/^[a-zA-Z0-9._-]+$/, { error: "Invalid entity value" }),
            ],
            { error: "Expected a key and a value" },
          ),
        )
        .transform(([key, value]) => ({ key, value })),
      run(player, { key, value }) {
        player.overrideProperty(key, value);
      },
    }),
  ],
  [
    "god",
    command({
      usage: "/god on|off",
      args: z.enum(["on", "off"], { error: "Expected on or off" }),
      run(player, state) {
        player.setInvulnerable(state === "on");
      },
    }),
  ],
  [
    "efx",
    command({
      usage: "/efx EFFECT",
      args: z.string().min(1, { error: "Expected an effect" }),
      run(player, effect) {
        player.showEffect(effect);
      },
    }),
  ],
  [
    "efc",
    command({
      usage: "/efc",
      // The Go version could not match a command without an argument, so
      // "/efc x" was the only way to call it. Both spellings work here.
      args: z.string(),
      run(player) {
        player.clearEffect();
      },
    }),
  ],
  [
    "spn",
    command({
      usage: "/spn TYPE",
      args: spawnableType,
      run(player, type) {
        const { hitmap } = player.region.terrain;
        for (const [dx, dy] of SPAWN_OFFSETS) {
          const x = player.x + dx;
          const y = player.y + dy;
          if (hitmap.fits(x, y, 1, 1)) {
            player.region.spawn(type, x, y);
            player.reply(`Spawned ${type}`);
            return;
          }
        }
        player.reply(`No room to spawn ${type} here`);
      },
    }),
  ],
]);

/**
 * Runs `message` if it is a slash command. Returns whether it was one, in
 * which case it must not be broadcast as chat, even if it was unknown,
 * malformed or failed.
 */
export function handleCheat(message: string, player: CheatTarget): boolean {
  if (!message.startsWith("/")) {
    return false;
  }

  const [, name = "", args = ""] = /^\/(\S*)\s*(.*)$/s.exec(message) ?? [];
  const found = COMMANDS.get(name);
  if (!found) {
    player.reply("Unknown command");
    return true;
  }

  logger.info({ eid: player.eid, cheat: name, args }, "running cheat");
  try {
    found.run(player, args.trim());
  } catch (err) {
    // This runs inside the websocket handler, where a throw is fatal.
    logger.error({ err, eid: player.eid, cheat: name, args }, "cheat failed");
    player.reply("Command failed");
  }
  return true;
}
