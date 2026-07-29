import assert from "node:assert/strict";
import test from "node:test";

import {
  MATCH_TIMEOUT_MS,
  botCountForMatch,
  botNickname,
  botTierLabel,
  shouldStartMatch,
} from "../shared/matchmaking-policy.ts";

test("4명이 모이면 대기시간과 관계없이 즉시 매칭한다", () => {
  assert.equal(shouldStartMatch(4, 0), true);
});

test("1~3명은 모든 리그에서 1분 이후 현재 인원으로 매칭한다", () => {
  for (const waitingCount of [1, 2, 3]) {
    assert.equal(shouldStartMatch(waitingCount, MATCH_TIMEOUT_MS - 1), false);
    assert.equal(shouldStartMatch(waitingCount, MATCH_TIMEOUT_MS), true);
  }
});

test("사람이 한 명일 때만 나머지 세 자리를 봇으로 채운다", () => {
  assert.equal(botCountForMatch(1), 3);
  assert.equal(botCountForMatch(2), 0);
  assert.equal(botCountForMatch(3), 0);
  assert.equal(botCountForMatch(4), 0);
});

test("리그별 봇 이름과 로딩 등급 표기를 구분한다", () => {
  assert.equal(botNickname("afternoon", 1), "초보 봇 1");
  assert.equal(botNickname("twilight", 2), "중급 봇 2");
  assert.equal(botNickname("midnight", 3), "고급 봇 3");
  assert.equal(botTierLabel("afternoon"), "BEGINNER BOT");
  assert.equal(botTierLabel("twilight"), "INTERMEDIATE BOT");
  assert.equal(botTierLabel("midnight"), "ADVANCED BOT");
});
