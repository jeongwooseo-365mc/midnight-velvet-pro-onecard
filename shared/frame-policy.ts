export const MAX_FRAME_TIER = 11;

function clampFrameTier(tier: number) {
  return Math.min(MAX_FRAME_TIER, Math.max(1, Math.floor(tier)));
}

export function frameTierForLevel(level: number) {
  return clampFrameTier(Math.floor(Math.max(1, level) / 10) + 1);
}

export function retainedFrameTier(input: {
  highestFrameTier?: number;
  currentLevel: number;
  equippedFrameTier?: number;
}) {
  return clampFrameTier(
    Math.max(
      input.highestFrameTier ?? 1,
      input.equippedFrameTier ?? 1,
      frameTierForLevel(input.currentLevel),
    ),
  );
}
