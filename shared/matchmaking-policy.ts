export type MatchmakingMode = "afternoon" | "twilight" | "midnight";

export const MATCH_TIMEOUT_MS = 60_000;

export function shouldStartMatch(waitingCount: number, oldestWaitMs: number) {
  if (waitingCount <= 0) return false;
  if (waitingCount >= 4) return true;
  return oldestWaitMs >= MATCH_TIMEOUT_MS;
}

export function botCountForMatch(humanCount: number) {
  return humanCount === 1 ? 3 : 0;
}

export function botNickname(mode: MatchmakingMode, botNumber: number) {
  const tier =
    mode === "afternoon"
      ? "초보 봇"
      : mode === "twilight"
        ? "중급 봇"
        : "고급 봇";
  return `${tier} ${botNumber}`;
}

export function botTierLabel(mode: MatchmakingMode) {
  if (mode === "afternoon") return "BEGINNER BOT";
  if (mode === "twilight") return "INTERMEDIATE BOT";
  return "ADVANCED BOT";
}
