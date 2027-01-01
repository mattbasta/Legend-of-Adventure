// The client has to know them too.
export { RegionType } from "../shared/regionType.ts";

export const WorldType = {
  Overworld: "overworld",
  Ether: "ether",
} as const;
export type WorldType = (typeof WorldType)[keyof typeof WorldType];
