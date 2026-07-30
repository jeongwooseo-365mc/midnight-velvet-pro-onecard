import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const app = await readFile(new URL("../app/GameApp.tsx", import.meta.url), "utf8");
const layout = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
const route = await readFile(new URL("../app/api/game/route.ts", import.meta.url), "utf8");
const boostPolicy = await readFile(new URL("../shared/boost-policy.ts", import.meta.url), "utf8");

test("앱 캔버스는 1440×900 기준으로 뷰포트 정중앙에 고정된다", () => {
  assert.match(css, /--canvas-width:\s*1440px/);
  assert.match(css, /--canvas-height:\s*900px/);
  assert.match(
    css,
    /\.scene\s*\{[^}]*position:\s*fixed[^}]*top:\s*50%[^}]*left:\s*50%[^}]*width:\s*var\(--canvas-width\)[^}]*height:\s*var\(--canvas-height\)[^}]*transform:\s*translate\(-50%,\s*-50%\)\s*scale\(var\(--viewport-scale,\s*1\)\)/s,
  );
  assert.match(css, /body\s*\{[^}]*overflow:\s*hidden[^}]*overscroll-behavior:\s*none/s);
});

test("16:10 캔버스는 화면 안에서 비율을 유지하고 휴대폰 가로 화면은 별도 배치를 사용한다", () => {
  assert.match(app, /const width = window\.innerWidth/);
  assert.match(app, /const height = window\.innerHeight/);
  assert.doesNotMatch(app, /visualViewport\?\.(?:width|height)/);
  assert.match(app, /Math\.min\(1,\s*width\s*\/\s*1440,\s*height\s*\/\s*900\)/);
  assert.match(app, /height <= 540/);
  assert.match(app, /dataset\.viewportLayout = phoneLandscape \? "phone" : "canvas"/);
  assert.match(css, /scale\(var\(--viewport-scale,\s*1\)\)/);
  assert.match(
    css,
    /@media\s*\(orientation:\s*landscape\)\s*and\s*\(max-height:\s*540px\)/,
  );
  assert.match(css, /:root\[data-viewport-layout="phone"\]\s+\.scene/);
  assert.match(css, /height:\s*100dvh/);
  assert.match(layout, /viewportFit:\s*"cover"/);
});

test("키보드 입력 중에는 캔버스 배율과 화면 분기를 다시 계산하지 않는다", () => {
  assert.match(app, /let textInputFocused = false/);
  assert.match(app, /if \(textInputFocused\) return/);
  assert.match(app, /document\.addEventListener\("focusin", handleFocusIn\)/);
  assert.match(app, /document\.addEventListener\("focusout", handleFocusOut\)/);
  assert.doesNotMatch(app, /visualViewport\?\.addEventListener/);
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
  assert.match(app, /className="button button--ghost account-exit-button"/);
  assert.match(app, />\s*게임 종료\s*<\/button>/);
  assert.match(css, /\.account-exit-button\s*\{[^}]*position:\s*absolute[^}]*top:\s*28px[^}]*right:\s*34px/s);
});

test("새 접속과 창 종료는 로그인 세션을 유지하지 않는다", () => {
  const activeCookie = route.match(
    /function sessionCookie[\s\S]*?(?=function expiredSessionCookie)/,
  )?.[0] ?? "";
  assert.doesNotMatch(activeCookie, /Max-Age=/);
  assert.match(
    app,
    /const enter = useCallback\(async \(\) => \{[\s\S]*?await api\("logout", \{ method: "POST" \}\)/,
  );
  assert.match(
    app,
    /url\.searchParams\.set\("action", "logout"\)[\s\S]*?navigator\.sendBeacon/,
  );
  assert.match(app, /<Account onAuthenticated=\{loadAuthenticatedSession\} onExit=\{exitGame\} \/>/);
});

test("메인로비는 리그 매칭과 2·3·4인 로딩 화면을 제공한다", () => {
  assert.match(app, /<h1>메인로비<\/h1>/);
  assert.match(app, /매칭 시작/);
  assert.match(css, /\.match-player-grid\[data-count="2"\]/);
  assert.match(css, /\.match-player-grid\[data-count="3"\]/);
  assert.match(route, /shouldStartMatch\(queued\.results\.length, oldestWait\)/);
  assert.match(route, /botCountForMatch\(participantRows\.length\)/);
  assert.match(app, /botTierLabel\(matchmaking\.mode\)/);
});

test("상점과 프로필의 초과 콘텐츠는 고정 캔버스 내부에서 스크롤된다", () => {
  assert.match(css, /\.shop-scrollbox,[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.profile-collection-scroll\s*\{[^}]*flex:\s*1 1 auto/s);
  assert.match(css, /\.shop-shell,[\s\S]*?overflow:\s*hidden/);
});

test("신규 계정 기본 벨벳은 0이고 부스트 이미지를 사용한다", () => {
  assert.match(route, /VALUES \(\?, \?, \?, \?, 0, 0, 'moon-deer'/);
  assert.match(boostPolicy, /\/boost-beginner-x2\.png/);
  assert.match(boostPolicy, /\/boost-intermediate-x2\.png/);
  assert.match(app, /src=\{boost\.image\}/);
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

test("휴대폰 인게임과 프로필의 장식 요소는 각 컨테이너 안에 유지된다", () => {
  assert.match(css, /\.turn-direction\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(
    css,
    /\.turn-direction\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\) 18px[^}]*padding-inline:\s*5px/s,
  );
  assert.match(
    css,
    /\.playing-card\.is-joker\.is-compact > b\s*\{[^}]*max-height:\s*calc\(100% - 30px\)[^}]*font-size:\s*\.62rem/s,
  );
  assert.match(
    css,
    /\.hand-card-wrap \.playing-card\.is-joker > b\s*\{[^}]*max-height:\s*calc\(100% - 28px\)[^}]*font-size:\s*\.62rem/s,
  );
  assert.match(
    css,
    /\.profile-summary__identity \.velvet-amount img\s*\{[^}]*width:\s*14px[^}]*height:\s*14px/s,
  );
});

test("휴대폰 프로필은 중복 벨벳을 숨기고 경험치 바를 남은 폭 안에서 줄인다", () => {
  assert.match(
    css,
    /\.profile-summary__identity \.velvet-amount\s*\{[^}]*display:\s*none!important/s,
  );
  assert.match(
    css,
    /\.profile-level\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0[^}]*max-width:\s*190px[^}]*grid-column:\s*auto/s,
  );
  assert.match(
    css,
    /@media \(orientation:\s*landscape\) and \(max-height:\s*540px\) and \(max-width:\s*700px\)[\s\S]*?\.profile-level\s*\{[^}]*max-width:\s*150px/s,
  );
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

test("가로형 태블릿 인트로의 상단·하단 문구는 안전 여백 안에 표시된다", () => {
  assert.match(
    css,
    /@media \(hover:\s*none\) and \(pointer:\s*coarse\) and \(orientation:\s*landscape\) and \(min-width:\s*821px\)/,
  );
  assert.match(
    css,
    /\.intro-wordmark\s*\{[^}]*top:\s*max\(50px,calc\(env\(safe-area-inset-top\) \+ 30px\)\)/s,
  );
  assert.match(
    css,
    /\.intro-footer\s*\{[^}]*bottom:\s*max\(50px,calc\(env\(safe-area-inset-bottom\) \+ 30px\)\)/s,
  );
});

test("대기 중 READY 문구를 숨기고 매칭 중에만 경과 시간을 표시한다", () => {
  assert.doesNotMatch(app, />READY</);
  assert.match(app, /\{queued && \(\s*<div className="match-console__status"/s);
  assert.match(app, /formatElapsed\(matchmaking\.elapsedSeconds\)/);
  assert.match(app, /className="match-console__timer"[\s\S]*?예상 대기시간: ~1분/s);
  assert.match(css, /\.match-console__timer\s*\{[^}]*display:\s*grid[^}]*justify-items:\s*center/s);
  assert.match(
    css,
    /\.queue-indicator\s*\{[^}]*top:\s*50%[^}]*left:\s*50%[^}]*transform:\s*translate\(-50%,-50%\)/s,
  );
});

test("낼 카드가 있을 때도 얇게 빛나는 드로우 덱을 선택할 수 있다", () => {
  assert.match(app, /canDraw && playable\.size > 0 \? "is-optional"/);
  assert.match(css, /\.draw-pile\.is-optional\s*\{[^}]*border:\s*2px solid rgba\(184,255,118,.78\)/s);
});

test("선택한 리그의 XP 안내는 매칭 버튼 왼쪽에 표시되고 레벨 조건을 유지한다", () => {
  assert.doesNotMatch(app, /시작 시 .*벨벳이 차감됩니다/);
  assert.match(app, /tier:\s*"초보 리그"/);
  assert.match(app, /description:\s*"XP 감소없음"/);
  assert.match(app, /tier:\s*"중수 리그"/);
  assert.match(app, /description:\s*"Lv\. 10 이상 · 더 많은 보상"/);
  assert.match(app, /tier:\s*"고수 리그"/);
  assert.match(app, /description:\s*"Lv\. 20 이상 · 아주 많은 보상"/);
  assert.doesNotMatch(app, /<small>\{MODES\[item\]\.tier\}<\/small>/);
  assert.doesNotMatch(app, /<em>\{MODES\[item\]\.description\}<\/em>/);
  assert.match(app, /className=\{`match-stake-note \$\{user\.level < MODES\[mode\]\.minLevel \? "is-locked" : ""\}`\}/);
  assert.match(app, /<strong>\{MODES\[mode\]\.tier\}<\/strong>/);
  assert.match(app, /<span>\{MODES\[mode\]\.description\}<\/span>/);
  assert.match(app, /user\.level < MODES\[mode\]\.minLevel/);
  assert.match(route, /assertModeLevel\(user, mode\)/);
  assert.match(route, /turnCount:\s*state\.turnNumber/);
});

test("프로필은 MY PROFILE 표지만 남기고 컬렉션 소개를 제거한다", () => {
  assert.match(app, /<p className="eyebrow">MY PROFILE<\/p>/);
  assert.doesNotMatch(app, /<h1>플레이어 컬렉션<\/h1>/);
  assert.doesNotMatch(app, /획득한 테두리와 아이콘, 사용 중인 부스트를 관리합니다\./);
  assert.match(css, /\.profile-heading\s*\{[^}]*min-height:\s*52px/s);
  assert.match(css, /\.profile-summary\s*\{[^}]*margin-top:\s*10px/s);
  assert.match(app, /onClick=\{onLogout\}>종료<\/button>/);
  assert.doesNotMatch(app, /onClick=\{onLogout\}>로그아웃<\/button>/);
});

test("울주 AI센터 로고와 카드 제출 애니메이션 및 XP 랭킹을 제공한다", () => {
  assert.match(app, /\/ulju-ai-center-logo\.png/);
  assert.match(app, /className="played-card-arrival"/);
  assert.match(css, /@keyframes playedCardRise/);
  assert.match(app, /XP 랭킹/);
  assert.match(route, /ORDER BY u\.xp DESC/);
});

test("획득한 레벨 테두리는 영구 보존되고 흑요석 안쪽은 청흑색으로 통일된다", () => {
  assert.match(route, /highest_frame_tier INTEGER NOT NULL DEFAULT 1/);
  assert.match(route, /highest_frame_tier = MAX\(highest_frame_tier, \?\)/);
  assert.match(route, /highestFrameTier:\s*user\.highest_frame_tier/);
  assert.match(app, /const unlockedFrameTier = user\.highestFrameTier/);
  const obsidian = css.match(/\.level-frame--10\s*\{[\s\S]*?\}/)?.[0] ?? "";
  assert.match(obsidian, /--frame-color:\s*#0b1020/);
  assert.match(obsidian, /border-color:\s*#0b1020/);
  assert.match(obsidian, /0 0 9px rgba\(103,139,209,.46\)/);
  assert.doesNotMatch(obsidian, /border-(?:top|right|bottom|left)-color/);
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
