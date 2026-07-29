export type BoostKind = "xp" | "velvet";
export type BoostTier = "beginner" | "intermediate";

export type BoostDefinition = {
  id: string;
  kind: BoostKind;
  tier: BoostTier;
  name: string;
  description: string;
  image: string;
  price: number;
  maxLevel: number;
  games: number;
  xpBonusBps: number;
  velvetBonusBps: number;
};

export type BoostActivity = {
  boostId: string;
  remainingGames: number;
};

export const BOOSTS = [
  {
    id: "beginner-boost",
    kind: "xp",
    tier: "beginner",
    name: "초급자 XP 부스트",
    description: "5판 동안 XP 2배",
    image: "/boost-beginner-x2.png",
    price: 500_000,
    maxLevel: 10,
    games: 5,
    xpBonusBps: 10_000,
    velvetBonusBps: 0,
  },
  {
    id: "intermediate-boost",
    kind: "xp",
    tier: "intermediate",
    name: "중급자 XP 부스트",
    description: "5판 동안 XP 2배",
    image: "/boost-intermediate-x2.png",
    price: 2_500_000,
    maxLevel: 20,
    games: 5,
    xpBonusBps: 10_000,
    velvetBonusBps: 0,
  },
  {
    id: "beginner-velvet-boost",
    kind: "velvet",
    tier: "beginner",
    name: "초급자 벨벳 부스트",
    description: "5판 동안 획득 벨벳 2배",
    image: "/boost-beginner-x2.png",
    price: 500_000,
    maxLevel: 10,
    games: 5,
    xpBonusBps: 0,
    velvetBonusBps: 10_000,
  },
  {
    id: "intermediate-velvet-boost",
    kind: "velvet",
    tier: "intermediate",
    name: "중급자 벨벳 부스트",
    description: "5판 동안 획득 벨벳 2배",
    image: "/boost-intermediate-x2.png",
    price: 2_500_000,
    maxLevel: 20,
    games: 5,
    xpBonusBps: 0,
    velvetBonusBps: 10_000,
  },
] as const satisfies readonly BoostDefinition[];

export function boostForId(boostId: string) {
  return BOOSTS.find((boost) => boost.id === boostId);
}

export function hasActiveBoostKind(
  activity: readonly BoostActivity[],
  kind: BoostKind,
) {
  return activity.some((entry) => {
    const boost = boostForId(entry.boostId);
    return entry.remainingGames > 0 && boost?.kind === kind;
  });
}

export function activeBoostBonusBps(
  activity: readonly BoostActivity[],
  kind: BoostKind,
) {
  return activity.reduce((highest, entry) => {
    if (entry.remainingGames <= 0) return highest;
    const boost = boostForId(entry.boostId);
    if (!boost || boost.kind !== kind) return highest;
    const bonus =
      kind === "xp" ? boost.xpBonusBps : boost.velvetBonusBps;
    return Math.max(highest, bonus);
  }, 0);
}
