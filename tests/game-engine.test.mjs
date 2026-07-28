import assert from "node:assert/strict";
import test from "node:test";

import {
  applyAutomaticTurn,
  applyPlayerAction,
  attackValue,
  createInitialState,
  getPlayableCards,
  levelForXp,
  readyGameStart,
  redactState,
} from "../server/game-engine.ts";

const card = (id, suit, rank, jokerKind) => ({
  id,
  suit,
  rank,
  ...(jokerKind ? { jokerKind } : {}),
});

const player = (id, hand, overrides = {}) => ({
  id,
  userId: overrides.isBot ? null : `user-${id}`,
  nickname: id,
  iconId: "moon-deer",
  iconImage: "/avatar-basic-deer.png",
  level: 1,
  frameTier: 1,
  isBot: false,
  hand,
  bankrupt: false,
  turnsTaken: 0,
  ...overrides,
});

function state(overrides = {}) {
  return {
    id: "game-1",
    roomId: "room-1",
    roomCode: "TEST",
    roomTitle: "테스트",
    mode: "afternoon",
    version: 0,
    turnNumber: 1,
    activePlayerIndex: 0,
    turnCardsPlayed: 0,
    turnDeadline: "2000-01-01T00:00:00.000Z",
    pendingDraw: 0,
    attackEffectValue: 0,
    attackEffectSeq: 0,
    direction: 1,
    actionEffectText: "",
    actionEffectSeq: 0,
    gameReady: true,
    phase: "playing",
    players: [
      player("p1", [card("c1", "clubs", "Q")]),
      player("p2", [card("c2", "hearts", "4")]),
    ],
    drawPile: [card("draw-1", "spades", "7")],
    discardPile: [card("top", "clubs", "3")],
    winnerId: null,
    recentEvent: "",
    pot: 1_000_000,
    ...overrides,
  };
}

test("공격 카드는 A +3, 2 +2, 조커 +3이다", () => {
  assert.equal(attackValue(card("a", "spades", "A")), 3);
  assert.equal(attackValue(card("two", "clubs", "2")), 2);
  assert.equal(attackValue(card("joker", "joker", "JOKER", "black")), 3);
  assert.equal(attackValue(card("king", "clubs", "K")), 0);
});

test("경험치 100마다 한 레벨이 오른다", () => {
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(99), 1);
  assert.equal(levelForXp(100), 2);
  assert.equal(levelForXp(990), 10);
});

test("공격 카드를 내면 누적 공격 이펙트 값과 순번이 갱신된다", () => {
  const game = state({
    players: [
      player("p1", [
        card("club-2", "clubs", "2"),
        card("club-a", "clubs", "A"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-2",
  });
  assert.equal(next.pendingDraw, 2);
  assert.equal(next.attackEffectValue, 2);
  assert.equal(next.attackEffectSeq, 1);
});

test("2 공격은 같은 숫자 2, 같은 무늬 A, 모든 조커, 같은 무늬 7로 대응한다", () => {
  const game = state({
    pendingDraw: 2,
    discardPile: [card("top", "diamonds", "2")],
    players: [
      player("p1", [
        card("heart-2", "hearts", "2"),
        card("diamond-a", "diamonds", "A"),
        card("heart-a", "hearts", "A"),
        card("red-joker", "joker", "JOKER", "color"),
        card("black-joker", "joker", "JOKER", "black"),
        card("diamond-7", "diamonds", "7"),
        card("diamond-j", "diamonds", "J"),
      ]),
      player("p2", [card("c2", "clubs", "4")]),
    ],
  });

  assert.deepEqual(
    getPlayableCards(game, game.players[0]).map(({ id }) => id),
    ["heart-2", "diamond-a", "red-joker", "black-joker", "diamond-7"],
  );
});

test("A 공격은 같은 숫자 A, 같은 무늬 2, 모든 조커, 같은 무늬 7로 대응한다", () => {
  const game = state({
    pendingDraw: 3,
    discardPile: [card("top", "diamonds", "A")],
    players: [
      player("p1", [
        card("heart-a", "hearts", "A"),
        card("diamond-2", "diamonds", "2"),
        card("club-2", "clubs", "2"),
        card("red-joker", "joker", "JOKER", "color"),
        card("black-joker", "joker", "JOKER", "black"),
        card("diamond-7", "diamonds", "7"),
      ]),
      player("p2", [card("c2", "clubs", "4")]),
    ],
  });

  assert.deepEqual(
    getPlayableCards(game, game.players[0]).map(({ id }) => id),
    ["heart-a", "diamond-2", "red-joker", "black-joker", "diamond-7"],
  );
});

test("조커 공격은 종류와 관계없는 조커 또는 스페이드 A만 받아친다", () => {
  const game = state({
    pendingDraw: 3,
    discardPile: [card("top", "joker", "JOKER", "black")],
    players: [
      player("p1", [
        card("spade-a", "spades", "A"),
        card("club-a", "clubs", "A"),
        card("red-joker", "joker", "JOKER", "color"),
        card("black-joker", "joker", "JOKER", "black"),
        card("spade-7", "spades", "7"),
      ]),
      player("p2", [card("c2", "clubs", "4")]),
    ],
  });

  assert.deepEqual(
    getPlayableCards(game, game.players[0]).map(({ id }) => id),
    ["spade-a", "red-joker", "black-joker"],
  );
});

test("공격 중이 아닐 때 조커는 모든 카드 위에 종류와 관계없이 놓을 수 있다", () => {
  const game = state({
    discardPile: [card("top", "clubs", "9")],
    players: [
      player("p1", [
        card("red-joker", "joker", "JOKER", "color"),
        card("black-joker", "joker", "JOKER", "black"),
        card("heart-4", "hearts", "4"),
      ]),
      player("p2", [card("c2", "clubs", "4")]),
    ],
  });

  assert.deepEqual(
    getPlayableCards(game, game.players[0]).map(({ id }) => id),
    ["red-joker", "black-joker"],
  );
});

test("낼 카드가 없는 새 턴도 자동 드로우 없이 행동을 기다린다", () => {
  const game = state({
    players: [
      player("p1", [card("heart-4", "hearts", "4")]),
      player("p2", [card("club-8", "clubs", "8")]),
    ],
    drawPile: [card("spade-7", "spades", "7")],
    discardPile: [card("club-k", "clubs", "K")],
  });

  assert.equal(game.players[0].hand.length, 1);
  assert.equal(game.players[0].turnsTaken, 0);
  assert.equal(game.activePlayerIndex, 0);
  assert.equal(game.turnNumber, 1);
});

test("드로우 덱이 비면 맨 위 카드를 제외한 낸 카드 더미를 재사용한다", () => {
  const game = state({
    players: [
      player("p1", [card("heart-9", "hearts", "9")]),
      player("p2", [card("diamond-4", "diamonds", "4")]),
    ],
    drawPile: [],
    discardPile: [
      card("recycled", "clubs", "5"),
      card("top", "diamonds", "7"),
    ],
  });

  const next = applyPlayerAction(game, "p1", { type: "draw" });
  assert.equal(next.players[0].hand.some(({ id }) => id === "recycled"), true);
  assert.deepEqual(next.discardPile.map(({ id }) => id), ["top"]);
});

test("12장이 된 플레이어는 파산하고 남은 플레이어가 승리한다", () => {
  const eleven = Array.from({ length: 11 }, (_, index) =>
    card(`h-${index}`, "hearts", String((index % 9) + 3)),
  );
  const game = state({
    players: [
      player("p1", eleven),
      player("p2", [card("club-8", "clubs", "8")]),
    ],
    drawPile: [card("draw", "spades", "7")],
    discardPile: [card("club-k", "clubs", "K")],
  });

  const next = applyPlayerAction(game, "p1", { type: "draw" });
  assert.equal(next.players[0].bankrupt, true);
  assert.equal(next.phase, "finished");
  assert.equal(next.winnerId, "p2");
});

test("낼 수 있는 카드가 있어도 드로우 덱에서 한 장을 받고 턴을 끝낼 수 있다", () => {
  const game = state({
    players: [
      player("p1", [card("club-q", "clubs", "Q")]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
    drawPile: [card("draw", "spades", "7")],
  });
  const next = applyPlayerAction(game, "p1", { type: "draw" });
  assert.equal(next.players[0].hand.length, 2);
  assert.equal(next.activePlayerIndex, 1);
  assert.equal(next.turnNumber, 2);
});

test("사람 플레이어의 타임아웃은 낼 카드와 관계없이 드로우 패널티가 적용된다", () => {
  const game = state({
    players: [
      player("p1", [card("club-q", "clubs", "Q")]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
    drawPile: [card("draw", "spades", "7")],
  });
  const next = applyAutomaticTurn(game);
  assert.equal(next.players[0].hand.length, 2);
  assert.equal(next.activePlayerIndex, 1);
});

test("카드를 한 장 이상 낸 사람의 타임아웃은 추가 드로우 없이 턴 종료로 처리된다", () => {
  const game = state({
    turnCardsPlayed: 1,
    players: [
      player("p1", [
        card("club-q", "clubs", "Q"),
        card("heart-q", "hearts", "Q"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
    drawPile: [card("draw", "spades", "7")],
  });
  const next = applyAutomaticTurn(game);
  assert.equal(next.players[0].hand.length, 2);
  assert.equal(next.drawPile.length, 1);
  assert.equal(next.activePlayerIndex, 1);
  assert.equal(next.turnNumber, 2);
});

test("마지막 카드를 내면 즉시 승리한다", () => {
  const next = applyPlayerAction(state(), "p1", {
    type: "play",
    cardId: "c1",
  });
  assert.equal(next.phase, "finished");
  assert.equal(next.winnerId, "p1");
  assert.equal(next.players[0].hand.length, 0);
});

test("같은 무늬만 남아 있어도 기본적으로 한 장을 내면 턴이 넘어간다", () => {
  const game = state({
    players: [
      player("p1", [
        card("club-4", "clubs", "4"),
        card("club-9", "clubs", "9"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-4",
  });
  assert.equal(next.activePlayerIndex, 1);
  assert.equal(next.turnCardsPlayed, 0);
});

test("같은 숫자가 남으면 턴과 15초 마감이 초기화된다", () => {
  const game = state({
    players: [
      player("p1", [
        card("club-4", "clubs", "4"),
        card("heart-4", "hearts", "4"),
        card("club-9", "clubs", "9"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-4",
  });
  assert.equal(next.activePlayerIndex, 0);
  assert.equal(next.turnCardsPlayed, 1);
  assert.deepEqual(
    getPlayableCards(next, next.players[0]).map(({ id }) => id),
    ["heart-4"],
  );
  assert.ok(Date.parse(next.turnDeadline) > Date.parse(game.turnDeadline));
});

test("공격을 시작한 플레이어는 같은 숫자 공격카드만 연속 제출할 수 있다", () => {
  const game = state({
    players: [
      player("p1", [
        card("club-2", "clubs", "2"),
        card("heart-2", "hearts", "2"),
        card("club-a", "clubs", "A"),
        card("black-joker", "joker", "JOKER", "black"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-2",
  });
  assert.deepEqual(
    getPlayableCards(next, next.players[0]).map(({ id }) => id),
    ["heart-2"],
  );
});

test("A 공격을 시작한 플레이어는 다른 무늬 A를 선택적으로 이어 낼 수 있다", () => {
  const game = state({
    discardPile: [card("top", "spades", "9")],
    players: [
      player("p1", [
        card("spade-a", "spades", "A"),
        card("diamond-a", "diamonds", "A"),
        card("spade-2", "spades", "2"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const firstAttack = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "spade-a",
  });
  assert.equal(firstAttack.activePlayerIndex, 0);
  assert.equal(firstAttack.pendingDraw, 3);
  assert.deepEqual(
    getPlayableCards(firstAttack, firstAttack.players[0]).map(({ id }) => id),
    ["diamond-a"],
  );

  const secondAttack = applyPlayerAction(firstAttack, "p1", {
    type: "play",
    cardId: "diamond-a",
  });
  assert.equal(secondAttack.activePlayerIndex, 1);
  assert.equal(secondAttack.pendingDraw, 6);
});

test("7 방어는 같은 무늬 공격 스택을 모두 지우고 턴을 넘긴다", () => {
  const game = state({
    pendingDraw: 5,
    discardPile: [card("top", "diamonds", "2")],
    players: [
      player("p1", [
        card("diamond-7", "diamonds", "7"),
        card("club-7", "clubs", "7"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "diamond-7",
  });
  assert.equal(next.pendingDraw, 0);
  assert.equal(next.activePlayerIndex, 1);
  assert.equal(next.actionEffectText, "방어");
});

test("K는 새 차례를 같은 플레이어에게 부여한다", () => {
  const game = state({
    players: [
      player("p1", [
        card("club-k", "clubs", "K"),
        card("club-8", "clubs", "8"),
        card("heart-k", "hearts", "K"),
        card("diamond-4", "diamonds", "4"),
      ]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-k",
  });
  assert.equal(next.activePlayerIndex, 0);
  assert.equal(next.turnNumber, 2);
  assert.equal(next.turnCardsPlayed, 0);
  assert.equal(next.players[0].turnsTaken, 1);
  assert.equal(next.actionEffectText, "다시");
  assert.deepEqual(
    getPlayableCards(next, next.players[0]).map(({ id }) => id),
    ["club-8", "heart-k"],
  );
});

test("K로 돌아온 새 차례에 낼 카드가 없으면 한 장을 뽑을 수 있다", () => {
  const game = state({
    players: [
      player("p1", [
        card("club-k", "clubs", "K"),
        card("heart-4", "hearts", "4"),
      ]),
      player("p2", [card("diamond-9", "diamonds", "9")]),
    ],
    drawPile: [card("draw", "spades", "7")],
  });
  const repeated = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-k",
  });
  assert.deepEqual(getPlayableCards(repeated, repeated.players[0]), []);
  const drawn = applyPlayerAction(repeated, "p1", { type: "draw" });
  assert.equal(drawn.players[0].hand.length, 2);
  assert.equal(drawn.activePlayerIndex, 1);
});

test("첫 플레이어는 게임마다 무작위로 선택되고 서버 준비 후 15초가 시작된다", () => {
  const originalRandom = Math.random;
  Math.random = () => 0.74;
  try {
    const created = createInitialState({
      gameId: "random-game",
      roomId: "random-room",
      roomCode: "RAND",
      roomTitle: "랜덤 선공",
      mode: "afternoon",
      pot: 1_000_000,
      players: [
        player("p1", []).valueOf(),
        player("p2", []).valueOf(),
        player("p3", []).valueOf(),
        player("p4", []).valueOf(),
      ].map(({ hand: _hand, bankrupt: _bankrupt, turnsTaken: _turnsTaken, ...entry }) => entry),
    });
    assert.equal(created.activePlayerIndex, 2);
    assert.equal(created.gameReady, false);
    assert.throws(
      () => applyPlayerAction(created, "p3", { type: "draw" }),
      /게임 시작 응답/,
    );
    const ready = readyGameStart(created);
    assert.equal(ready.gameReady, true);
    assert.ok(Date.parse(ready.turnDeadline) > Date.now());
  } finally {
    Math.random = originalRandom;
  }
});

test("Q는 진행 방향을 뒤집고 직전 순서의 플레이어에게 턴을 넘긴다", () => {
  const game = state({
    players: [
      player("p1", [card("club-q", "clubs", "Q"), card("heart-3", "hearts", "3")]),
      player("p2", [card("heart-4", "hearts", "4")]),
      player("p3", [card("spade-5", "spades", "5")]),
      player("p4", [card("diamond-6", "diamonds", "6")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-q",
  });
  assert.equal(next.direction, -1);
  assert.equal(next.activePlayerIndex, 3);
  assert.equal(next.actionEffectText, "백");
});

test("J는 다음 생존 플레이어를 건너뛴다", () => {
  const game = state({
    players: [
      player("p1", [card("club-j", "clubs", "J"), card("heart-3", "hearts", "3")]),
      player("p2", [card("heart-4", "hearts", "4")], { bankrupt: true }),
      player("p3", [card("spade-5", "spades", "5")]),
      player("p4", [card("diamond-6", "diamonds", "6")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-j",
  });
  assert.equal(next.activePlayerIndex, 3);
  assert.equal(next.actionEffectText, "점프");
});

test("2인 게임에서 J를 내면 다시 내 차례가 된다", () => {
  const game = state({
    players: [
      player("p1", [card("club-j", "clubs", "J"), card("heart-3", "hearts", "3")]),
      player("p2", [card("heart-4", "hearts", "4")]),
    ],
  });
  const next = applyPlayerAction(game, "p1", {
    type: "play",
    cardId: "club-j",
  });
  assert.equal(next.activePlayerIndex, 0);
  assert.equal(next.turnNumber, 2);
});

test("상대 손패는 공개 상태에서 숨긴다", () => {
  const game = state();
  const visible = redactState(game, "user-p1");
  assert.equal(visible.myHand.length, 1);
  assert.equal("hand" in visible.players[1], false);
  assert.equal(visible.players[1].handCount, 1);
  assert.equal(visible.direction, 1);
});
