import assert from "node:assert/strict";
import test from "node:test";

import {
  minimumLevelForMode,
  minimumXpForMode,
  velvetRewardForResult,
  xpRewardForResult,
} from "../shared/reward-policy.ts";

test("리그별 입장 레벨과 XP 하한을 적용한다", () => {
  assert.equal(minimumLevelForMode("afternoon"), 1);
  assert.equal(minimumLevelForMode("twilight"), 10);
  assert.equal(minimumLevelForMode("midnight"), 20);
  assert.equal(minimumXpForMode("twilight"), 900);
  assert.equal(minimumXpForMode("midnight"), 1_900);
});

test("게임 상단의 전체 턴 수를 기준으로 리그별 벨벳을 지급한다", () => {
  assert.deepEqual(velvetRewardForResult("afternoon", true, 10), {
    base: 80_000,
    bonus: 0,
    earned: 80_000,
  });
  assert.equal(velvetRewardForResult("afternoon", false, 10).earned, 20_000);
  assert.equal(velvetRewardForResult("twilight", true, 10).earned, 200_000);
  assert.equal(velvetRewardForResult("twilight", false, 10).earned, 50_000);
  assert.equal(velvetRewardForResult("midnight", true, 10).earned, 500_000);
  assert.equal(velvetRewardForResult("midnight", false, 10).earned, 125_000);
});

test("승리 벨벳 보너스는 턴 기반 승리 보상에 적용한다", () => {
  assert.deepEqual(velvetRewardForResult("twilight", true, 10, 2_000), {
    base: 200_000,
    bonus: 40_000,
    earned: 240_000,
  });
});

test("벨벳 부스트는 승패와 관계없이 획득 벨벳을 2배로 만든다", () => {
  assert.deepEqual(velvetRewardForResult("afternoon", true, 10, 0, 10_000), {
    base: 80_000,
    bonus: 80_000,
    earned: 160_000,
  });
  assert.deepEqual(velvetRewardForResult("midnight", false, 10, 0, 10_000), {
    base: 125_000,
    bonus: 125_000,
    earned: 250_000,
  });
});

test("승리 XP 배수와 XP 보너스를 함께 적용한다", () => {
  const twilight = xpRewardForResult({
    mode: "twilight",
    won: true,
    turnCount: 10,
    currentXp: 900,
    xpBonusBps: 2_000,
  });
  assert.equal(twilight.base, 40);
  assert.equal(twilight.bonus, 8);
  assert.equal(twilight.earned, 48);

  const midnight = xpRewardForResult({
    mode: "midnight",
    won: true,
    turnCount: 10,
    currentXp: 1_900,
  });
  assert.equal(midnight.earned, 80);
});

test("패배 XP 보호와 리그 하한을 함께 적용한다", () => {
  const protectedLoss = xpRewardForResult({
    mode: "midnight",
    won: false,
    turnCount: 10,
    currentXp: 2_000,
    lossProtectionBps: 5_000,
  });
  assert.equal(protectedLoss.base, -20);
  assert.equal(protectedLoss.protected, 10);
  assert.equal(protectedLoss.earned, -10);
  assert.equal(protectedLoss.nextXp, 1_990);

  const flooredLoss = xpRewardForResult({
    mode: "twilight",
    won: false,
    turnCount: 20,
    currentXp: 905,
  });
  assert.equal(flooredLoss.earned, -5);
  assert.equal(flooredLoss.protected, 15);
  assert.equal(flooredLoss.nextXp, 900);
});

test("애프터눈은 승리 시 턴당 2 XP, 패배 시 턴당 1 XP를 얻는다", () => {
  assert.equal(
    xpRewardForResult({
      mode: "afternoon",
      won: true,
      turnCount: 7,
      currentXp: 0,
    }).earned,
    14,
  );
  assert.equal(
    xpRewardForResult({
      mode: "afternoon",
      won: false,
      turnCount: 7,
      currentXp: 0,
    }).earned,
    7,
  );
});
