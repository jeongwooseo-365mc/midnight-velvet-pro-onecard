import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const app = await readFile(new URL("../app/GameApp.tsx", import.meta.url), "utf8");
const route = await readFile(new URL("../app/api/game/route.ts", import.meta.url), "utf8");

test("앱 캔버스는 1440×900 기준으로 가운데 정렬된다", () => {
  assert.match(css, /--canvas-width:\s*1440px/);
  assert.match(css, /--canvas-height:\s*900px/);
  assert.match(css, /width:\s*min\(100%,\s*var\(--canvas-width\)\)/);
  assert.match(
    css,
    /margin:\s*max\(0px,\s*calc\(\(100svh\s*-\s*var\(--canvas-height\)\)\s*\/\s*2\)\)\s*auto/,
  );
});

test("브라우저가 더 클 때 바깥 여백은 기본색으로 남는다", () => {
  assert.match(css, /--outer-ink:\s*#08060a/);
  assert.match(css, /html\s*\{[^}]*background:\s*var\(--outer-ink\)/s);
  assert.match(css, /body\s*\{[^}]*background:\s*var\(--outer-ink\)/s);
});

test("상점 상품과 보유 아이콘의 칸 크기가 안정적으로 고정된다", () => {
  assert.match(
    css,
    /\.shop-product\s*\{[^}]*grid-template-columns:\s*88px\s+minmax\(0,1fr\)\s+auto/s,
  );
  assert.match(css, /\.shop-product\s*\{[^}]*min-height:\s*126px/s);
  assert.match(
    css,
    /\.owned-icon-grid,\s*\.owned-frame-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,minmax\(0,1fr\)\)/s,
  );
  assert.match(css, /\.owned-icon-grid article,[^}]*\.owned-boost-grid article\s*\{[^}]*min-height:\s*112px/s);
});

test("인게임 타이머와 활성 좌석은 연두색으로 강하게 표시된다", () => {
  assert.match(css, /\.hand-timer-track span\s*\{[^}]*#78df64[^}]*#c9ff7c/s);
  assert.match(css, /\.game-seat\.is-active\s*\{[^}]*border:\s*6px solid #b8ff76/s);
  assert.match(css, /\.draw-pile\.is-ready\s*\{[^}]*#b8ff76/s);
  assert.match(css, /\.game-seat\.is-one-card\s*\{[^}]*#9bb8ff/s);
});

test("내부 칸 너비는 브라우저 전체 폭 단위에 의존하지 않는다", () => {
  assert.doesNotMatch(css, /\d+(?:\.\d+)?vw\b/);
});

test("계정 화면은 안내 문구 없이 중앙 폼과 좌측 상단 로고만 사용한다", () => {
  assert.doesNotMatch(app, /WELCOME BACK|YOUR SEAT IS RESERVED|첫 좌석을 준비할게요|시작 지원금/);
  assert.match(css, /\.scene--account\s*\{[^}]*place-items:\s*center/s);
  assert.match(css, /\.account-brand\s*\{[^}]*position:\s*absolute[^}]*top:\s*28px[^}]*left:\s*34px/s);
});

test("메인로비는 리그 매칭과 2·3·4인 로딩 화면을 제공한다", () => {
  assert.match(app, /<h1>메인로비<\/h1>/);
  assert.match(app, /매칭 시작/);
  assert.match(css, /\.match-player-grid\[data-count="2"\]/);
  assert.match(css, /\.match-player-grid\[data-count="3"\]/);
  assert.match(route, /const MATCH_TIMEOUT_MS = 60_000/);
  assert.match(route, /if \(mode === "afternoon"\) selected = queued\.results/);
  assert.match(route, /else if \(queued\.results\.length >= 2\) selected = queued\.results/);
});

test("상점과 프로필의 초과 콘텐츠는 고정 캔버스 내부에서 스크롤된다", () => {
  assert.match(css, /\.shop-scrollbox,[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.profile-collection-scroll\s*\{[^}]*flex:\s*1 1 auto/s);
  assert.match(css, /\.shop-shell,[\s\S]*?overflow:\s*hidden/);
});

test("신규 계정 기본 벨벳은 0이고 부스트 이미지를 사용한다", () => {
  assert.match(route, /VALUES \(\?, \?, \?, \?, 0, 0, 'moon-deer'/);
  assert.match(app, /\/boost-beginner-x2\.png/);
  assert.match(app, /\/boost-intermediate-x2\.png/);
});

test("매칭 완료는 조작을 먼저 잠그고 5초 안내 뒤 로딩 화면으로 이동한다", () => {
  assert.match(app, /setMatchFoundGate\(\{ roomId: next\.room\.id, messageVisible: false, seconds: 5 \}\)/);
  assert.match(app, /매칭이 완료되었습니다/);
  assert.match(app, /}, 1_000\)\)/);
  assert.match(app, /setScene\("match-loading"\)[\s\S]*?}, 6_000\)\)/);
  assert.match(css, /\.match-found-lock\s*\{[^}]*z-index:\s*90[^}]*pointer-events:\s*all/s);
});

test("START 화면 없이 인게임에서 서버 준비 응답 후 첫 턴을 시작한다", () => {
  assert.doesNotMatch(app, /MatchStartScreen|\/match-start\.png|"match-start"/);
  assert.match(app, /서버 시작 응답 수신 중/);
  assert.match(app, /api<\{ game: PublicGame \}>\("game-ready"/);
  assert.match(route, /if \(action === "game-ready"\) return gameReady/);
  assert.match(route, /state\.players\[state\.activePlayerIndex\]\.id/);
});

test("룰북과 진행 방향 및 특수 카드 연출이 화면에 연결된다", () => {
  assert.match(app, /원카드 룰북/);
  assert.match(app, /J는 점프, K는 한 번 더, Q는 플레이어 순서 반대/);
  assert.match(app, /className="turn-direction"/);
  assert.match(app, /game\.direction === -1 \? "↻" : "↺"/);
  assert.match(app, /className="table-action-effect"/);
  assert.match(app, /card\.suit === "joker" \? "JOKER" : card\.rank/);
  assert.match(app, /is-final-card/);
});

test("터치 화면용 상단 바와 2열 컬렉션을 제공한다", () => {
  assert.match(css, /\.topbar\s*\{[^}]*height:\s*84px[^}]*min-height:\s*84px/s);
  assert.match(css, /\.topbar \.profile-chip\s*\{[^}]*min-height:\s*66px/s);
  assert.match(
    css,
    /\.topbar \.brand-logo--compact > span\s*\{[^}]*display:\s*flex[^}]*align-items:\s*baseline/s,
  );
  assert.match(
    css,
    /\.owned-icon-grid,\.owned-frame-grid,\.owned-boost-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,minmax\(0,1fr\)\)/s,
  );
  assert.match(css, /@media \(max-width:\s*560px\)[\s\S]*?\.shop-product\s*\{[^}]*min-height:\s*192px/s);
});

test("대기 중 READY 문구를 숨기고 매칭 중에만 경과 시간을 표시한다", () => {
  assert.doesNotMatch(app, />READY</);
  assert.match(app, /\{queued && \(\s*<div className="match-console__status"/s);
  assert.match(app, /formatElapsed\(matchmaking\.elapsedSeconds\)/);
  assert.match(
    css,
    /\.queue-indicator\s*\{[^}]*top:\s*50%[^}]*left:\s*50%[^}]*transform:\s*translate\(-50%,-50%\)/s,
  );
});

test("낼 카드가 있을 때도 얇게 빛나는 드로우 덱을 선택할 수 있다", () => {
  assert.match(app, /canDraw && playable\.size > 0 \? "is-optional"/);
  assert.match(css, /\.draw-pile\.is-optional\s*\{[^}]*border:\s*2px solid rgba\(184,255,118,.78\)/s);
});

test("애프터눈 리그 정산은 승자 100만, 패자 10만 벨벳이다", () => {
  assert.match(route, /state\.mode === "afternoon"[\s\S]*?\?\s*won[\s\S]*?\?\s*1_000_000[\s\S]*?:\s*100_000/);
});

test("세 BGM은 화면 전환과 원카드 상태에 따라 하나의 오디오 컨트롤러에서 루프 전환된다", async () => {
  assert.match(app, /lobby:\s*"\/audio\/gothic-cafe-jazz-lobby\.mp3"/);
  assert.match(app, /game:\s*"\/audio\/holdem-pub-normal\.mp3"/);
  assert.match(app, /"one-card":\s*"\/audio\/one-card-tension\.mp3"/);
  assert.match(app, /screen === "game" \? \(oneCardInProgress \? "one-card" : "game"\) : "lobby"/);
  assert.match(app, /source\.loop = true/);
  assert.match(app, /previousGain\.gain\.linearRampToValueAtTime\(0, now \+ 0\.45\)/);
  assert.doesNotMatch(app, /createOscillator\(/);

  const assets = [
    "../public/audio/gothic-cafe-jazz-lobby.mp3",
    "../public/audio/holdem-pub-normal.mp3",
    "../public/audio/one-card-tension.mp3",
  ];
  for (const asset of assets) {
    const data = await readFile(new URL(asset, import.meta.url));
    assert.ok(data.length > 700_000);
  }
});
