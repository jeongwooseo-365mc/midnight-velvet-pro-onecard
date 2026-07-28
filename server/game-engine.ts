export type Mode = "afternoon" | "twilight" | "midnight";
export type Suit = "spades" | "hearts" | "diamonds" | "clubs" | "joker";
export type JokerKind = "color" | "black";

export type Card = {
  id: string;
  suit: Suit;
  rank: string;
  jokerKind?: JokerKind;
};

export type EnginePlayer = {
  id: string;
  userId: string | null;
  nickname: string;
  iconId: string;
  iconImage: string;
  level: number;
  frameTier: number;
  isBot: boolean;
  hand: Card[];
  bankrupt: boolean;
  turnsTaken: number;
};

export type GameState = {
  id: string;
  roomId: string;
  roomCode: string;
  roomTitle: string;
  mode: Mode;
  version: number;
  turnNumber: number;
  activePlayerIndex: number;
  turnCardsPlayed: number;
  turnDeadline: string;
  pendingDraw: number;
  attackEffectValue: number;
  attackEffectSeq: number;
  direction?: 1 | -1;
  actionEffectText?: string;
  actionEffectSeq?: number;
  gameReady?: boolean;
  phase: "playing" | "finished";
  players: EnginePlayer[];
  drawPile: Card[];
  discardPile: Card[];
  winnerId: string | null;
  recentEvent: string;
  pot: number;
};

export type PlayerAction =
  | { type: "play"; cardId: string }
  | { type: "draw" }
  | { type: "end" };

const SUITS = ["spades", "hearts", "diamonds", "clubs"] as const;
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const NUMBER_RANKS = new Set(["2", "3", "4", "5", "6", "7", "8", "9", "10"]);
const TURN_MS = 15_000;

export function levelForXp(xp: number) {
  return Math.max(1, Math.floor(Math.max(0, xp) / 100) + 1);
}

function deadline() {
  return new Date(Date.now() + TURN_MS).toISOString();
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createDeck(): Card[] {
  const cards: Card[] = [];
  SUITS.forEach((suit) => {
    RANKS.forEach((rank) => cards.push({ id: `${suit}-${rank}`, suit, rank }));
  });
  cards.push({ id: "joker-color", suit: "joker", rank: "JOKER", jokerKind: "color" });
  cards.push({ id: "joker-black", suit: "joker", rank: "JOKER", jokerKind: "black" });
  return shuffle(cards);
}

export function createInitialState(input: {
  gameId: string;
  roomId: string;
  roomCode: string;
  roomTitle: string;
  mode: Mode;
  pot: number;
  players: Omit<EnginePlayer, "hand" | "bankrupt" | "turnsTaken">[];
}): GameState {
  const deck = createDeck();
  const players: EnginePlayer[] = input.players.map((player) => ({
    ...player,
    hand: [],
    bankrupt: false,
    turnsTaken: 0,
  }));
  for (let count = 0; count < 7; count += 1) {
    players.forEach((player) => {
      const card = deck.pop();
      if (card) player.hand.push(card);
    });
  }
  const safeTopIndex = deck.findIndex((card) => attackValue(card) === 0);
  const [topCard] = deck.splice(safeTopIndex >= 0 ? safeTopIndex : deck.length - 1, 1);
  const activePlayerIndex =
    players.length > 0 ? Math.floor(Math.random() * players.length) : 0;
  const state: GameState = {
    id: input.gameId,
    roomId: input.roomId,
    roomCode: input.roomCode,
    roomTitle: input.roomTitle,
    mode: input.mode,
    version: 0,
    turnNumber: 1,
    activePlayerIndex,
    turnCardsPlayed: 0,
    turnDeadline: deadline(),
    pendingDraw: 0,
    attackEffectValue: 0,
    attackEffectSeq: 0,
    direction: 1,
    actionEffectText: "",
    actionEffectSeq: 0,
    gameReady: false,
    phase: "playing",
    players,
    drawPile: deck,
    discardPile: [topCard],
    winnerId: null,
    recentEvent: `${players[activePlayerIndex]?.nickname ?? "플레이어"}의 첫 차례를 준비하고 있습니다.`,
    pot: input.pot,
  };
  return state;
}

function cardColor(card: Card): "red" | "black" {
  if (card.suit === "hearts" || card.suit === "diamonds" || card.jokerKind === "color") {
    return "red";
  }
  return "black";
}

export function attackValue(card: Card) {
  if (card.suit === "joker") return 3;
  if (card.rank === "A") return 3;
  if (card.rank === "2") return 2;
  return 0;
}

function normalMatch(candidate: Card, top: Card) {
  if (candidate.suit === "joker") return true;
  if (top.suit === "joker") {
    return cardColor(candidate) === cardColor(top);
  }
  return candidate.suit === top.suit || candidate.rank === top.rank;
}

function attackMatch(candidate: Card, top: Card) {
  if (
    top.suit !== "joker" &&
    candidate.suit === top.suit &&
    candidate.rank === "7"
  ) {
    return true;
  }
  if (top.suit === "joker") {
    return (
      candidate.suit === "joker" ||
      (candidate.suit === "spades" && candidate.rank === "A")
    );
  }
  if (candidate.suit === "joker") return true;
  if (top.rank === "2") {
    return candidate.rank === "2" || (candidate.suit === top.suit && candidate.rank === "A");
  }
  if (top.rank === "A") {
    return candidate.rank === "A" || (candidate.suit === top.suit && candidate.rank === "2");
  }
  return false;
}

function continuationMatch(candidate: Card, top: Card) {
  if (top.suit !== "joker" && top.rank === "K") {
    return candidate.rank === "K" || candidate.suit === top.suit;
  }
  const sameRankCanContinue = top.rank === "A" || NUMBER_RANKS.has(top.rank);
  return sameRankCanContinue && candidate.rank === top.rank;
}

export function getPlayableCards(state: GameState, player: EnginePlayer): Card[] {
  if (state.phase !== "playing" || player.bankrupt) return [];
  const top = state.discardPile[state.discardPile.length - 1];
  if (state.turnCardsPlayed > 0) {
    return player.hand.filter((card) => continuationMatch(card, top));
  }
  return player.hand.filter((card) =>
    state.pendingDraw > 0 ? attackMatch(card, top) : normalMatch(card, top),
  );
}

function activePlayer(state: GameState) {
  return state.players[state.activePlayerIndex];
}

function recyclePile(state: GameState) {
  if (state.drawPile.length > 0 || state.discardPile.length <= 1) return;
  const top = state.discardPile.pop();
  state.drawPile = shuffle(state.discardPile);
  state.discardPile = top ? [top] : [];
  state.recentEvent = "낸 카드 더미를 다시 섞어 드로우 덱을 보충했습니다.";
}

function drawCards(state: GameState, player: EnginePlayer, count: number) {
  const drawn: Card[] = [];
  for (let i = 0; i < count; i += 1) {
    recyclePile(state);
    const card = state.drawPile.pop();
    if (!card) break;
    player.hand.push(card);
    drawn.push(card);
  }
  if (player.hand.length >= 12) {
    player.bankrupt = true;
    state.recentEvent = `${player.nickname}님이 12장에 도달해 파산했습니다.`;
  } else {
    state.recentEvent = `${player.nickname}님이 ${drawn.length}장을 받았습니다.`;
  }
  return drawn;
}

function livingPlayers(state: GameState) {
  return state.players.filter((player) => !player.bankrupt);
}

function finish(state: GameState, winner: EnginePlayer) {
  state.phase = "finished";
  state.winnerId = winner.id;
  state.turnDeadline = new Date().toISOString();
  state.recentEvent = `${winner.nickname}님이 마지막 카드를 내고 승리했습니다.`;
}

function turnDirection(state: GameState): 1 | -1 {
  return state.direction === -1 ? -1 : 1;
}

function nextLivingIndex(state: GameState, steps = 1) {
  let next = state.activePlayerIndex;
  let moved = 0;
  while (moved < steps) {
    next =
      (next + turnDirection(state) + state.players.length) %
      state.players.length;
    if (!state.players[next].bankrupt) moved += 1;
  }
  return next;
}

function advanceTurn(state: GameState, steps = 1) {
  const current = activePlayer(state);
  current.turnsTaken += 1;
  const living = livingPlayers(state);
  if (living.length <= 1) {
    finish(state, living[0] ?? current);
    return;
  }
  state.activePlayerIndex = nextLivingIndex(state, steps);
  state.turnNumber += 1;
  state.turnCardsPlayed = 0;
  state.turnDeadline = deadline();
  if (!state.recentEvent.includes("파산") && !state.recentEvent.includes("받았습니다")) {
    state.recentEvent = `${state.players[state.activePlayerIndex].nickname}님의 차례입니다.`;
  }
}

function repeatTurn(state: GameState) {
  const current = activePlayer(state);
  current.turnsTaken += 1;
  state.turnNumber += 1;
  state.turnCardsPlayed = 0;
  state.turnDeadline = deadline();
  state.recentEvent = `${current.nickname}님의 차례가 다시 시작됩니다.`;
}

export function readyGameStart(original: GameState): GameState {
  const state = structuredClone(original);
  if (state.phase !== "playing" || state.gameReady !== false) return state;
  state.gameReady = true;
  state.turnDeadline = deadline();
  state.recentEvent = `${activePlayer(state).nickname}님의 첫 차례입니다.`;
  return state;
}

export function resolveForcedTurns(original: GameState): GameState {
  return structuredClone(original);
}

function playCard(state: GameState, player: EnginePlayer, cardId: string) {
  const playable = getPlayableCards(state, player);
  const card = playable.find((candidate) => candidate.id === cardId);
  if (!card) throw new Error("지금 낼 수 없는 카드입니다.");
  const topBeforePlay = state.discardPile[state.discardPile.length - 1];
  const answeringAttack = state.pendingDraw > 0 && state.turnCardsPlayed === 0;
  const defended =
    answeringAttack &&
    topBeforePlay.suit !== "joker" &&
    card.rank === "7" &&
    card.suit === topBeforePlay.suit;
  const handIndex = player.hand.findIndex((candidate) => candidate.id === card.id);
  player.hand.splice(handIndex, 1);
  state.discardPile.push(card);
  state.turnCardsPlayed += 1;
  const addedAttack = defended ? 0 : attackValue(card);
  const showEffect = (text: string) => {
    state.actionEffectText = text;
    state.actionEffectSeq = (state.actionEffectSeq ?? 0) + 1;
  };
  if (defended) {
    state.pendingDraw = 0;
    state.attackEffectValue = 0;
    showEffect("방어");
  } else if (addedAttack > 0) {
    state.pendingDraw += addedAttack;
    state.attackEffectValue = state.pendingDraw;
    state.attackEffectSeq = (state.attackEffectSeq ?? 0) + 1;
    showEffect(`+${state.pendingDraw}!`);
  }
  state.recentEvent = `${player.nickname}님이 ${card.rank}${card.suit === "joker" ? "" : ` ${card.suit}`} 카드를 냈습니다.`;
  if (player.hand.length === 0) {
    finish(state, player);
    return;
  }
  if (player.hand.length === 1) state.recentEvent = `${player.nickname}님, 원카드!`;

  if (defended) {
    advanceTurn(state);
    return;
  }
  if (card.rank === "Q") {
    state.direction = turnDirection(state) === 1 ? -1 : 1;
    showEffect("백");
    advanceTurn(state);
    return;
  }
  if (card.rank === "J") {
    showEffect("점프");
    advanceTurn(state, 2);
    return;
  }
  if (card.rank === "K") {
    showEffect("다시");
    repeatTurn(state);
    return;
  }

  const remaining = getPlayableCards(state, player);
  if (remaining.length > 0) {
    state.turnDeadline = deadline();
  } else {
    advanceTurn(state);
  }
}

export function applyPlayerAction(
  original: GameState,
  playerId: string,
  action: PlayerAction,
): GameState {
  const state = structuredClone(original);
  if (state.phase !== "playing") throw new Error("이미 종료된 게임입니다.");
  if (state.gameReady === false) throw new Error("게임 시작 응답을 확인하고 있습니다.");
  const player = activePlayer(state);
  if (player.id !== playerId) throw new Error("현재 차례가 아닙니다.");
  if (player.bankrupt) throw new Error("파산한 플레이어는 행동할 수 없습니다.");

  if (action.type === "play") {
    playCard(state, player, action.cardId);
  } else if (action.type === "draw") {
    if (state.turnCardsPlayed > 0) {
      throw new Error("카드를 낸 뒤에는 드로우 덱을 선택할 수 없습니다.");
    }
    const isAnsweringAttack = state.pendingDraw > 0 && state.turnCardsPlayed === 0;
    const count = isAnsweringAttack ? state.pendingDraw : 1;
    if (isAnsweringAttack) state.pendingDraw = 0;
    drawCards(state, player, count);
    advanceTurn(state);
  } else {
    if (state.turnCardsPlayed < 1) throw new Error("카드를 한 장 이상 낸 뒤 턴을 종료할 수 있습니다.");
    state.recentEvent = `${player.nickname}님이 턴을 마쳤습니다.`;
    advanceTurn(state);
  }
  return state;
}

export function applyAutomaticTurn(original: GameState): GameState {
  const state = structuredClone(original);
  if (state.phase !== "playing" || state.gameReady === false) return state;
  const player = activePlayer(state);
  const playable = getPlayableCards(state, player);
  if (player.isBot && playable.length > 0) {
    const selected = playable[Math.floor(Math.random() * playable.length)];
    playCard(state, player, selected.id);
    return state;
  }
  if (state.turnCardsPlayed > 0) {
    state.recentEvent = `${player.nickname}님의 시간이 끝나 턴이 종료되었습니다.`;
    advanceTurn(state);
    return state;
  }
  const isAnsweringAttack = state.pendingDraw > 0 && state.turnCardsPlayed === 0;
  const count = isAnsweringAttack ? state.pendingDraw : 1;
  if (isAnsweringAttack) state.pendingDraw = 0;
  drawCards(state, player, count);
  if (!player.isBot && state.phase === "playing") {
    state.recentEvent = player.bankrupt
      ? state.recentEvent
      : `${player.nickname}님의 시간이 끝나 카드 ${count}장을 받고 턴이 종료되었습니다.`;
  }
  advanceTurn(state);
  return state;
}

export function redactState(
  state: GameState,
  viewerUserId: string | null,
  result: unknown = null,
) {
  const viewer = state.players.find((player) => player.userId === viewerUserId);
  const active =
    state.phase === "playing" && state.gameReady !== false
      ? activePlayer(state)
      : null;
  return {
    id: state.id,
    roomId: state.roomId,
    roomCode: state.roomCode,
    roomTitle: state.roomTitle,
    mode: state.mode,
    version: state.version,
    turnNumber: state.turnNumber,
    turnDeadline: state.turnDeadline,
    activePlayerId: active?.id ?? null,
    players: state.players.map((player) => ({
      id: player.id,
      userId: player.userId,
      nickname: player.nickname,
      iconId: player.iconId,
      iconImage: player.iconImage,
      level: player.level,
      frameTier: player.frameTier ?? Math.min(11, Math.floor(Math.max(1, player.level) / 10) + 1),
      isBot: player.isBot,
      handCount: player.hand.length,
      bankrupt: player.bankrupt,
      isActive: active?.id === player.id,
      oneCard: player.hand.length === 1,
    })),
    myPlayerId: viewer?.id ?? null,
    myHand: viewer?.hand ?? [],
    playableCardIds:
      viewer && active?.id === viewer.id
        ? getPlayableCards(state, viewer).map((card) => card.id)
        : [],
    turnCardsPlayed: viewer && active?.id === viewer.id ? state.turnCardsPlayed : 0,
    pendingDraw: state.pendingDraw,
    attackEffectValue: state.attackEffectValue ?? 0,
    attackEffectSeq: state.attackEffectSeq ?? 0,
    direction: turnDirection(state),
    actionEffectText:
      state.actionEffectText ??
      (state.attackEffectValue > 0 ? `+${state.attackEffectValue}!` : ""),
    actionEffectSeq: state.actionEffectSeq ?? state.attackEffectSeq ?? 0,
    gameReady: state.gameReady ?? true,
    drawCount: state.drawPile.length,
    topCard: state.discardPile[state.discardPile.length - 1],
    recentEvent: state.recentEvent,
    phase: state.phase,
    winnerId: state.winnerId,
    result,
  };
}
