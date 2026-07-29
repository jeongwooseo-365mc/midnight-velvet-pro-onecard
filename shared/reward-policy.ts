import type { Mode } from "../server/game-engine";

const MODE_MINIMUM_LEVEL: Record<Mode, number> = {
  afternoon: 1,
  twilight: 10,
  midnight: 20,
};

const VELVET_PER_TURN: Record<Mode, number> = {
  afternoon: 2_000,
  twilight: 5_000,
  midnight: 12_500,
};

export function minimumLevelForMode(mode: Mode) {
  return MODE_MINIMUM_LEVEL[mode];
}

export function minimumXpForMode(mode: Mode) {
  return (minimumLevelForMode(mode) - 1) * 100;
}

export function velvetRewardForResult(
  mode: Mode,
  won: boolean,
  turnCount: number,
  winningIconBonusBps = 0,
  velvetBoostBonusBps = 0,
) {
  const turns = Math.max(0, Math.floor(turnCount));
  const base = turns * VELVET_PER_TURN[mode] * (won ? 4 : 1);
  const winningIconBonus = won
    ? Math.floor((base * Math.max(0, winningIconBonusBps)) / 10_000)
    : 0;
  const boostBonus = Math.floor(
    (base * Math.max(0, velvetBoostBonusBps)) / 10_000,
  );
  const bonus = winningIconBonus + boostBonus;
  return { base, bonus, earned: base + bonus };
}

export function xpRewardForResult(input: {
  mode: Mode;
  won: boolean;
  turnCount: number;
  currentXp: number;
  xpBonusBps?: number;
  lossProtectionBps?: number;
}) {
  const turns = Math.max(0, Math.floor(input.turnCount));
  const multiplier =
    input.mode === "afternoon"
      ? input.won
        ? 2
        : 1
      : input.mode === "twilight"
        ? input.won
          ? 4
          : -1
        : input.won
          ? 8
          : -2;
  const base = turns * multiplier;

  if (base >= 0) {
    const bonus = Math.floor(
      (base * Math.max(0, input.xpBonusBps ?? 0)) / 10_000,
    );
    const earned = base + bonus;
    return {
      base,
      bonus,
      protected: 0,
      earned,
      nextXp: input.currentXp + earned,
    };
  }

  const directProtection = Math.floor(
    (Math.abs(base) * Math.min(10_000, Math.max(0, input.lossProtectionBps ?? 0))) /
      10_000,
  );
  const unclampedEarned = base + directProtection;
  const nextXp = Math.max(
    minimumXpForMode(input.mode),
    input.currentXp + unclampedEarned,
  );
  const earned = nextXp - input.currentXp;
  return {
    base,
    bonus: 0,
    protected: Math.max(0, earned - base),
    earned,
    nextXp,
  };
}
