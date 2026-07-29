import assert from "node:assert/strict";
import test from "node:test";

import {
  frameTierForLevel,
  retainedFrameTier,
} from "../shared/frame-policy.ts";

test("레벨 테두리는 10레벨 단위로 열리고 100레벨 이후 월식으로 고정된다", () => {
  assert.equal(frameTierForLevel(1), 1);
  assert.equal(frameTierForLevel(10), 2);
  assert.equal(frameTierForLevel(90), 10);
  assert.equal(frameTierForLevel(100), 11);
  assert.equal(frameTierForLevel(150), 11);
});

test("한번 획득한 레벨 테두리는 XP와 레벨이 감소해도 유지된다", () => {
  assert.equal(
    retainedFrameTier({
      highestFrameTier: 10,
      currentLevel: 82,
      equippedFrameTier: 4,
    }),
    10,
  );
  assert.equal(
    retainedFrameTier({
      highestFrameTier: 2,
      currentLevel: 20,
      equippedFrameTier: 2,
    }),
    3,
  );
});
