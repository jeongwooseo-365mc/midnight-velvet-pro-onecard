import assert from "node:assert/strict";
import test from "node:test";

import {
  BOOSTS,
  activeBoostBonusBps,
  hasActiveBoostKind,
} from "../shared/boost-policy.ts";

test("XP·벨벳 초급자와 중급자 부스트의 가격과 적용 판수를 설정한다", () => {
  assert.deepEqual(
    BOOSTS.map(({ id, name, price, games }) => ({ id, name, price, games })),
    [
      {
        id: "beginner-boost",
        name: "초급자 XP 부스트",
        price: 500_000,
        games: 5,
      },
      {
        id: "intermediate-boost",
        name: "중급자 XP 부스트",
        price: 2_500_000,
        games: 5,
      },
      {
        id: "beginner-velvet-boost",
        name: "초급자 벨벳 부스트",
        price: 500_000,
        games: 5,
      },
      {
        id: "intermediate-velvet-boost",
        name: "중급자 벨벳 부스트",
        price: 2_500_000,
        games: 5,
      },
    ],
  );
});

test("초급자와 중급자는 같은 이미지를 XP·벨벳 부스트가 공유한다", () => {
  assert.equal(BOOSTS[0].image, BOOSTS[2].image);
  assert.equal(BOOSTS[1].image, BOOSTS[3].image);
});

test("같은 종류의 초급·중급 부스트는 활성 상태가 겹치지 않는다", () => {
  const activity = [{ boostId: "beginner-boost", remainingGames: 3 }];
  assert.equal(hasActiveBoostKind(activity, "xp"), true);
  assert.equal(hasActiveBoostKind(activity, "velvet"), false);
});

test("과거 데이터에 같은 종류 두 등급이 남아도 2배를 초과해 적용하지 않는다", () => {
  const activity = [
    { boostId: "beginner-boost", remainingGames: 3 },
    { boostId: "intermediate-boost", remainingGames: 2 },
    { boostId: "beginner-velvet-boost", remainingGames: 4 },
  ];
  assert.equal(activeBoostBonusBps(activity, "xp"), 10_000);
  assert.equal(activeBoostBonusBps(activity, "velvet"), 10_000);
});
