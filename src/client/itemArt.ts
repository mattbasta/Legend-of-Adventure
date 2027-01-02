/** How large a picture in `items.png` is, in its own pixels. */
export const ITEM_SIZE = 24;
/** Weapons are to the right of everything else. */
const GOODS_COLUMNS = 5;
/** And potions are below the food. */
const POTION_ROWS = 5;

const WEAPONS = ["sw", "bo", "ma", "ax", "ha", "st"];
const WEAPON_PREFIXES = [
  "plain",
  "forged",
  "sharp",
  "broad",
  "old",
  "leg",
  "fla",
  "agile",
  "bane",
  "ench",
  "evil",
  "spite",
  "ether",
  "ancie",
];

export interface ItemArt {
  /** Where the picture starts in `items.png`. */
  x: number;
  y: number;
  /** What it is, for who cannot see it. The game has no names for items. */
  kind: "Weapon" | "Food" | "Potion";
  /** How strong it is, for a weapon. */
  level: string | null;
}

/** What an item looks like, by its code, such as `f2` or `wsw.sharp.12`. */
export function artOf(code: string): ItemArt {
  if (code[0] === "w") {
    const [weapon, prefix, level] = code.slice(1).split(".");
    const column = GOODS_COLUMNS + WEAPON_PREFIXES.indexOf(prefix!);
    return {
      x: column * ITEM_SIZE,
      y: WEAPONS.indexOf(weapon!) * ITEM_SIZE,
      kind: "Weapon",
      level: level ?? null,
    };
  }
  const isPotion = code[0] === "p";
  const index = parseInt(code.slice(1), 10);
  const row = Math.floor(index / GOODS_COLUMNS) + (isPotion ? POTION_ROWS : 0);
  return {
    x: (index % GOODS_COLUMNS) * ITEM_SIZE,
    y: row * ITEM_SIZE,
    kind: isPotion ? "Potion" : "Food",
    level: null,
  };
}
