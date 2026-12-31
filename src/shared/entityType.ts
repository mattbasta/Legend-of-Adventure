export const EntityType = {
  player: "player",
  item: "item",
  chest: "chest",
  pot: "pot",

  homely: "homely",
  soldier: "soldier",
  child: "child",
  bully: "bully",
  trader: "trader",

  deathWaker: "death_waker",
  zombie: "zombie",

  wolf: "wolf",
  sheep: "sheep",
} as const;
export type EntityType = (typeof EntityType)[keyof typeof EntityType];
