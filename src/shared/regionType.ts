/** In a file of its own for the same reason as LOCAL_EID. */
export const RegionType = {
  Field: "field",
  Dungeon: "dungeon",
  Shop: "shop",
  House: "house",
} as const;
export type RegionType = (typeof RegionType)[keyof typeof RegionType];
