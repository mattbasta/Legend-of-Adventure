import { absurd } from "../util.ts";
import type { ServerMessage } from "../shared/messages.ts";

/**
 * The strings that src/client/ still speaks. Goes away, along with this file,
 * once the client speaks JSON; docs/protocol.md has the format.
 */
export function encodeLegacy(message: ServerMessage): string {
  const event = (code: string, origin: string | null, body: string) =>
    `${code}evt:${origin ?? ""}\n${body}`;

  switch (message.type) {
    case "hello":
      return "haldo";
    case "leavingLevel":
      return "flv";
    case "level":
      return `lev${JSON.stringify(message.level)}`;
    case "inventory":
      return `inv${message.slots
        .map((slot, i) => `${i}:${slot?.code ?? ""}:${slot?.count ?? 0}`)
        .join("\n")}`;
    case "health":
      return `hea${message.health}`;
    case "youDied":
      return "dea";
    case "effect":
      return message.effect === null
        ? event("efc", null, "")
        : event("efx", null, message.effect);

    case "entityAdded":
      return event("add", message.origin, JSON.stringify(message.entity));
    case "entityUpdated":
      return event("epu", message.origin, JSON.stringify(message.changes));
    case "entityOverridden":
      return event(
        "epu",
        message.origin,
        JSON.stringify({ [message.key]: message.value }),
      );
    case "entityDied":
      return event("ded", message.origin, "");
    case "entityRemoved":
      return event("del", message.origin, message.origin);
    case "chat":
      return event(
        "cha",
        message.origin,
        `${message.x} ${message.y}\n${message.text}`,
      );
    case "sound":
      return event(
        "snd",
        message.origin,
        `${message.sound}:${message.x}:${message.y}`,
      );
    case "particles": {
      const { x, y, macro, count, on } = message;
      const target = on === null ? "" : ` ${on}`;
      return event(
        "pma",
        message.origin,
        `${x} ${y} ${macro} ${count}${target}`,
      );
    }

    default:
      return absurd(message);
  }
}

/** Not checked: whatever comes out still has to go through the schema. */
export function decodeLegacy(frame: string): unknown {
  const [code] = frame.split("\n", 1);
  const body = frame.slice(code!.length + 1);
  const numbers = body.split(":").map(parseFloat);
  switch (code) {
    case "loc": {
      const [x, y, velX, velY, dirX, dirY] = numbers;
      const velocity = [velX, velY];
      return { type: "move", x, y, velocity, direction: [dirX, dirY] };
    }
    case "lev":
      return { type: "slide", x: numbers[0], y: numbers[1] };
    case "cha":
      return { type: "chat", text: body };
    case "cyc":
      return { type: "cycle", to: { f: "forward", b: "back" }[body] };
    case "use":
      return { type: "use", slot: numbers[0] };
    case "dro":
      return { type: "drop" };
    default:
      return null;
  }
}
