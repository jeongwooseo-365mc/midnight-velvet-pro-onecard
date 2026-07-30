"use client";

import {
  type CSSProperties,
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { botTierLabel } from "../shared/matchmaking-policy";
import { frameTierForLevel } from "../shared/frame-policy";

type Screen =
  | "intro"
  | "account"
  | "lobby"
  | "match-loading"
  | "game"
  | "result"
  | "returning"
  | "shop"
  | "profile";
type Mode = "afternoon" | "twilight" | "midnight";
type BgmMode = "lobby" | "game" | "one-card";

type TauriWindowHandle = {
  close: () => Promise<void>;
  isFullscreen: () => Promise<boolean>;
  setFullscreen: (fullscreen: boolean) => Promise<void>;
};

type TauriProcessHandle = {
  exit?: (code?: number) => Promise<void>;
};

declare global {
  interface Window {
    __TAURI__?: {
      process?: TauriProcessHandle;
      window?: {
        getCurrentWindow?: () => TauriWindowHandle;
      };
    };
  }
}

type User = {
  id: string;
  nickname: string;
  velvet: number;
  reservedVelvet: number;
  xp: number;
  level: number;
  equippedIconId: string;
  equippedIconImage: string;
  equippedIconName: string;
  equippedFrameTier: number;
  highestFrameTier: number;
  musicVolume: number;
};

type UserIcon = {
  id: string;
  name: string;
  description: string;
  image: string;
  price: number;
  velvetBonus: number;
  xpBonus: number;
  lossProtection: number;
  owned: boolean;
  equipped: boolean;
};

type RankingPlayer = {
  rank: number;
  nickname: string;
  level: number;
  xp: number;
  iconImage: string;
};

type BoostProduct = {
  id: string;
  kind: "xp" | "velvet";
  tier: "beginner" | "intermediate";
  name: string;
  description: string;
  image: string;
  price: number;
  maxLevel: number;
  games: number;
  xpBonusBps: number;
  velvetBonusBps: number;
  eligible: boolean;
  canPurchase: boolean;
  owned: boolean;
  activeGames: number;
};

type RoomSummary = {
  id: string;
  code: string;
  title: string;
  mode: Mode;
  hostNickname: string;
  playerCount: number;
  maxPlayers: number;
  status: "waiting" | "loading" | "starting" | "playing" | "finished";
  createdAt: string;
};

type RoomPlayer = {
  id: string;
  userId: string | null;
  nickname: string;
  isBot: boolean;
  ready: boolean;
  seatNo: number;
  level: number;
  iconId: string;
  iconImage: string;
  frameTier: number;
};

type RoomDetail = RoomSummary & {
  hostUserId: string;
  players: RoomPlayer[];
  gameId: string | null;
  readyDeadlineAt: string | null;
};

type Card = {
  id: string;
  suit: "spades" | "hearts" | "diamonds" | "clubs" | "joker";
  rank: string;
  jokerKind?: "color" | "black";
};

type GamePlayer = {
  id: string;
  userId: string | null;
  nickname: string;
  iconId: string;
  iconImage: string;
  level: number;
  frameTier: number;
  isBot: boolean;
  handCount: number;
  bankrupt: boolean;
  isActive: boolean;
  oneCard: boolean;
};

type ResultEntry = {
  playerId: string;
  nickname: string;
  place: number;
  won: boolean;
  bankrupt: boolean;
  xpBase: number;
  xpBonus: number;
  xpProtected: number;
  xpEarned: number;
  velvetBase: number;
  velvetBonus: number;
  velvetEarned: number;
  levelBefore: number;
  levelAfter: number;
};

type GameResult = {
  gameId: string;
  mode: Mode;
  pot: number;
  winnerId: string;
  entries: ResultEntry[];
  finishedAt: string;
};

type PublicGame = {
  id: string;
  roomId: string;
  roomCode: string;
  roomTitle: string;
  mode: Mode;
  version: number;
  turnNumber: number;
  turnDeadline: string;
  activePlayerId: string | null;
  players: GamePlayer[];
  myPlayerId: string | null;
  myHand: Card[];
  playableCardIds: string[];
  turnCardsPlayed: number;
  pendingDraw: number;
  attackEffectValue: number;
  attackEffectSeq: number;
  direction: 1 | -1;
  actionEffectText: string;
  actionEffectSeq: number;
  gameReady: boolean;
  drawCount: number;
  topCard: Card;
  recentEvent: string;
  phase: "playing" | "finished";
  winnerId: string | null;
  result: GameResult | null;
};

type Matchmaking =
  | { state: "idle" }
  | {
      state: "queued";
      mode: Mode;
      queuedAt: string;
      elapsedSeconds: number;
      waitingCount: number;
    }
  | {
      state: "loading";
      mode: Mode;
      room: RoomDetail;
      loadedCount: number;
      humanCount: number;
      loadedPlayerIds: string[];
    }
  | {
      state: "starting";
      mode: Mode;
      room: RoomDetail;
      game: PublicGame;
    };

type MatchFoundGate = {
  roomId: string;
  messageVisible: boolean;
  seconds: number;
};

type ApiEnvelope<T> = {
  ok: boolean;
  data: T;
  error: { code: string; message: string } | null;
  serverTime: string;
};

class ApiRequestError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const MODES: Record<
  Mode,
  {
    label: string;
    eyebrow: string;
    minLevel: number;
    tier: string;
    description: string;
  }
> = {
  afternoon: {
    label: "애프터눈",
    eyebrow: "BEGINNER",
    minLevel: 1,
    tier: "초보 리그",
    description: "XP 감소없음",
  },
  twilight: {
    label: "트와일라잇",
    eyebrow: "INTERMEDIATE",
    minLevel: 10,
    tier: "중수 리그",
    description: "Lv. 10 이상 · 더 많은 보상",
  },
  midnight: {
    label: "미드나이트",
    eyebrow: "ADVANCED",
    minLevel: 20,
    tier: "고수 리그",
    description: "Lv. 20 이상 · 아주 많은 보상",
  },
};

const SUIT_SYMBOL: Record<Card["suit"], string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
  joker: "✦",
};

const formatVelvet = (value: number) =>
  new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }).format(value);

const formatSignedXp = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatVelvet(Math.abs(value))}`;

const formatElapsed = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

const newRequestId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

async function api<T>(
  action: string,
  options?: {
    method?: "GET" | "POST";
    payload?: Record<string, unknown>;
    signal?: AbortSignal;
  },
): Promise<T> {
  const method = options?.method ?? "GET";
  const url = new URL("/api/game", window.location.origin);
  url.searchParams.set("action", action);
  if (method === "GET" && options?.payload) {
    Object.entries(options.payload).forEach(([key, value]) => {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    });
  }
  const response = await fetch(url, {
    method,
    credentials: "include",
    headers: method === "POST" ? { "content-type": "application/json" } : undefined,
    body: method === "POST" ? JSON.stringify(options?.payload ?? {}) : undefined,
    signal: options?.signal,
  });
  const envelope = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !envelope.ok) {
    throw new ApiRequestError(
      envelope.error?.code ?? "request_failed",
      envelope.error?.message ?? "요청을 처리하지 못했습니다.",
    );
  }
  return envelope.data;
}

const BGM_TRACKS: Record<BgmMode, string> = {
  lobby: "/audio/gothic-cafe-jazz-lobby.mp3",
  game: "/audio/holdem-pub-normal.mp3",
  "one-card": "/audio/one-card-tension.mp3",
};

class VelvetAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers: Partial<Record<BgmMode, AudioBuffer>> = {};
  private loading: Promise<void> | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private activeMode: BgmMode | null = null;
  private activeStartedAt = 0;
  private activeOffset = 0;
  private positions: Record<BgmMode, number> = {
    lobby: 0,
    game: 0,
    "one-card": 0,
  };
  private mode: BgmMode = "lobby";

  async start() {
    if (!this.context) {
      this.context = new AudioContext({
        latencyHint: "playback",
        sampleRate: 48_000,
      });
      this.master = this.context.createGain();
      this.master.gain.value = 0.063;
      this.master.connect(this.context.destination);
    }
    await this.context.resume();
    this.loading ??= this.loadTracks();
    try {
      await this.loading;
    } catch (error) {
      this.loading = null;
      throw error;
    }
    this.playMode(this.mode);
  }

  setVolume(percent: number) {
    if (!this.master || !this.context) return;
    const normalized = Math.min(100, Math.max(0, percent)) / 100;
    this.master.gain.setTargetAtTime(normalized * 0.18, this.context.currentTime, 0.03);
  }

  stop() {
    if (!this.context) return;
    this.sources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // The source may have stopped naturally.
      }
    });
    this.sources.clear();
    this.activeSource = null;
    this.activeGain = null;
    this.activeMode = null;
    void this.context.close();
    this.context = null;
    this.master = null;
    this.loading = null;
  }

  setMode(mode: BgmMode) {
    if (mode === this.mode && this.activeSource) return;
    this.mode = mode;
    this.playMode(mode);
  }

  cardSound() {
    if (!this.context || !this.master) return;
    const length = Math.floor(this.context.sampleRate * 0.12);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2);
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    filter.type = "bandpass";
    filter.frequency.value = 1_350;
    filter.Q.value = 0.65;
    gain.gain.value = 0.13;
    source.buffer = buffer;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
  }

  private async loadTracks() {
    await Promise.all(
      (Object.entries(BGM_TRACKS) as [BgmMode, string][]).map(async ([mode, url]) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`BGM을 불러오지 못했습니다: ${url}`);
        const encoded = await response.arrayBuffer();
        if (!this.context) return;
        this.buffers[mode] = await this.context.decodeAudioData(encoded);
      }),
    );
  }

  private playMode(mode: BgmMode) {
    if (!this.context || !this.master || this.activeMode === mode) return;
    const buffer = this.buffers[mode];
    if (!buffer) return;

    const now = this.context.currentTime;
    const previousSource = this.activeSource;
    const previousGain = this.activeGain;
    if (this.activeMode && previousSource) {
      const previousBuffer = this.buffers[this.activeMode];
      if (previousBuffer) {
        this.positions[this.activeMode] =
          (this.activeOffset + Math.max(0, now - this.activeStartedAt)) % previousBuffer.duration;
      }
    }

    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const offset = this.positions[mode] % buffer.duration;
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    gain.gain.setValueAtTime(previousSource ? 0 : 1, now);
    source.connect(gain).connect(this.master);
    source.addEventListener("ended", () => this.sources.delete(source));
    source.start(now, offset);
    this.sources.add(source);

    if (previousSource && previousGain) {
      previousGain.gain.cancelScheduledValues(now);
      previousGain.gain.setValueAtTime(previousGain.gain.value, now);
      previousGain.gain.linearRampToValueAtTime(0, now + 0.45);
      gain.gain.linearRampToValueAtTime(1, now + 0.45);
      window.setTimeout(() => {
        try {
          previousSource.stop();
        } catch {
          // A completed fade may already have stopped the source.
        }
      }, 520);
    }

    this.activeSource = source;
    this.activeGain = gain;
    this.activeMode = mode;
    this.activeStartedAt = now;
    this.activeOffset = offset;
  }
}

const LEVEL_FRAME_NAMES = [
  "견습",
  "월철",
  "청동",
  "은월",
  "황금",
  "에메랄드",
  "사파이어",
  "자수정",
  "루비",
  "흑요석",
  "월식",
] as const;

function VelvetAmount({
  value,
  signed = false,
}: {
  value: number;
  signed?: boolean;
}) {
  const sign = signed ? (value > 0 ? "+" : value < 0 ? "−" : "+") : "";
  return (
    <span className="velvet-amount">
      <img src="/velvet-currency.png" alt="" aria-hidden="true" />
      <span>{sign}{formatVelvet(Math.abs(value))}</span>
    </span>
  );
}

function Mark({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="brand-logo brand-logo--compact" aria-label="미드나이트 벨벳 프로 원카드">
        <img src="/logo-compact-crest.png" alt="" aria-hidden="true" />
        <span><strong>미드나이트 벨벳</strong><small>프로 원카드</small></span>
      </div>
    );
  }
  return (
    <div className="brand-logo brand-logo--full" aria-label="미드나이트 벨벳 프로 원카드">
      <img src="/logo-full-crest.png" alt="" aria-hidden="true" />
      <span><strong>미드나이트 벨벳</strong><small>프로 원카드</small></span>
    </div>
  );
}

function EnglishWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`english-wordmark ${compact ? "english-wordmark--compact" : ""}`}>
      <strong>MIDNIGHT VELVET</strong>
      <span>PRO ONE-CARD</span>
    </div>
  );
}

function Avatar({
  image,
  name,
  level = 1,
  frameTier,
  size = "md",
}: {
  image?: string;
  name: string;
  level?: number;
  frameTier?: number;
  size?: "sm" | "md" | "lg";
}) {
  const tier = Math.min(11, Math.max(1, frameTier ?? frameTierForLevel(level)));
  return (
    <span
      className={`avatar avatar--${size} level-frame level-frame--${tier}`}
      style={image ? { backgroundImage: `url(${image})` } : undefined}
      role="img"
      aria-label={`${name} 아이콘, ${LEVEL_FRAME_NAMES[tier - 1]} 테두리`}
    >
      {!image && name.slice(0, 1)}
    </span>
  );
}

function TopBar({
  user,
  onProfile,
  matchmaking,
}: {
  user: User | null;
  onProfile?: () => void;
  matchmaking?: Matchmaking;
}) {
  return (
    <header className="topbar">
      <div className="topbar__brand" aria-hidden="true">
        <Mark compact />
      </div>
      {matchmaking?.state === "queued" && (
        <div className="queue-indicator" role="status">
          <i aria-hidden="true" />
          <span>{MODES[matchmaking.mode].label} 매칭</span>
          <strong>{formatElapsed(matchmaking.elapsedSeconds)}</strong>
          <small>{matchmaking.waitingCount}/4</small>
        </div>
      )}
      <div className="topbar__actions">
        <span className="server-status"><i aria-hidden="true" /> 서버 연결됨</span>
        {user && (
          <>
            <span className="wallet"><VelvetAmount value={user.velvet} /></span>
            {onProfile ? <button className="profile-chip" onClick={onProfile}>
              <Avatar image={user.equippedIconImage} name={user.nickname} level={user.level} frameTier={user.equippedFrameTier} size="sm" />
              <span><small>Lv. {user.level}</small><strong>{user.nickname}</strong></span>
            </button> : <div className="profile-chip profile-chip--static" aria-label="현재 화면에서는 프로필을 변경할 수 없습니다.">
              <Avatar image={user.equippedIconImage} name={user.nickname} level={user.level} frameTier={user.equippedFrameTier} size="sm" />
              <span><small>Lv. {user.level}</small><strong>{user.nickname}</strong></span>
            </div>}
          </>
        )}
      </div>
    </header>
  );
}

function MatchFoundOverlay({ gate }: { gate: MatchFoundGate | null }) {
  if (!gate) return null;
  return (
    <div className={`match-found-lock ${gate.messageVisible ? "is-visible" : ""}`} role="alert" aria-live="assertive">
      <div className="match-found-lock__shade" />
      <section className="match-found-popup">
        <span aria-hidden="true">♛</span>
        <div>
          <strong>매칭이 완료되었습니다</strong>
          <small>{gate.seconds}초 후 매치 로딩 화면으로 이동합니다.</small>
        </div>
      </section>
    </div>
  );
}

function Intro({
  onReady,
}: {
  onReady: () => void;
}) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const progressTimer = window.setInterval(() => {
      setProgress(Math.min(100, Math.floor(((Date.now() - startedAt) / 5_000) * 100)));
    }, 80);
    const readyTimer = window.setTimeout(() => {
      setProgress(100);
      onReady();
    }, 5_000);
    return () => {
      window.clearInterval(progressTimer);
      window.clearTimeout(readyTimer);
    };
  }, [onReady]);

  return (
    <main className="scene scene--intro">
      <div className="intro-grain" aria-hidden="true" />
      <header className="intro-wordmark"><EnglishWordmark compact /></header>
      <div className="intro-center">
        <section className="intro-copy">
          <p className="eyebrow">THE VELVET TABLE OPENS AT MIDNIGHT</p>
          <Mark />
          <p className="intro-copy__description">
            AI 기반으로 만들어진 온라인 원카드
            <br />당신의 카드를 내고 밤의 주인이 되어보세요.
          </p>
          <div className="intro-loader" aria-label={`게임 데이터 로딩 ${progress}%`}>
            <div><span>VELVET TABLE LOADING</span><strong>{progress}%</strong></div>
            <i><b style={{ transform: `scaleX(${progress / 100})` }} /></i>
            <small>{progress < 100 ? "테이블과 플레이어 정보를 준비하고 있습니다." : "입장 경로를 확인하고 있습니다."}</small>
          </div>
        </section>
        <div className="intro-dealer-stage" aria-hidden="true">
          <span className="intro-dealer-halo" />
          <img src="/dealer-intro.png" alt="" />
        </div>
      </div>
      <footer className="intro-footer">
        <span>© 2026 MIDNIGHT VELVET PRO ONE-CARD</span>
        <span>ALL RIGHTS RESERVED.</span>
      </footer>
    </main>
  );
}

function Account({
  onAuthenticated,
  onExit,
}: {
  onAuthenticated: (user: User) => void | Promise<void>;
  onExit: () => void | Promise<void>;
}) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [duplicateState, setDuplicateState] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const checkNickname = async () => {
    if (nickname.trim().length < 2) {
      setError("닉네임은 2자 이상 입력해 주세요.");
      return;
    }
    setDuplicateState("checking");
    setError("");
    try {
      const result = await api<{ available: boolean }>("check-nickname", {
        payload: { nickname: nickname.trim() },
      });
      setDuplicateState(result.available ? "available" : "taken");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "중복 확인에 실패했습니다.");
      setDuplicateState("idle");
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (tab === "register" && duplicateState !== "available") {
      setError("닉네임 중복 확인을 먼저 완료해 주세요.");
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ user: User }>(tab === "login" ? "login" : "register", {
        method: "POST",
        payload: { nickname: nickname.trim(), password },
      });
      await onAuthenticated(data.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "계정 요청을 처리하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="scene scene--account">
      <button
        className="button button--ghost account-exit-button"
        type="button"
        onClick={() => void onExit()}
      >
        게임 종료
      </button>
      <header className="account-brand" aria-label="미드나이트 벨벳 프로 원카드">
        <Mark compact />
        <EnglishWordmark compact />
        <img
          className="account-partner-logo"
          src="/ulju-ai-center-logo.png"
          alt="울주 AI센터"
        />
      </header>
      <section className="account-panel velvet-panel">
        <div className="segmented" role="tablist" aria-label="계정 방식">
          <button className={tab === "login" ? "is-active" : ""} onClick={() => setTab("login")} role="tab">
            로그인
          </button>
          <button className={tab === "register" ? "is-active" : ""} onClick={() => setTab("register")} role="tab">
            간단 회원가입
          </button>
        </div>
        <form onSubmit={submit} className="account-form">
          <label>
            <span>닉네임</span>
            <div className="inline-field">
              <input
                value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value);
                  setDuplicateState("idle");
                }}
                minLength={2}
                maxLength={12}
                autoComplete="username"
                placeholder="2–12자"
                required
              />
              {tab === "register" && (
                <button type="button" onClick={checkNickname}>
                  {duplicateState === "checking" ? "확인 중" : "중복 확인"}
                </button>
              )}
            </div>
            {tab === "register" && duplicateState === "available" && (
              <small className="field-success">사용 가능한 닉네임입니다.</small>
            )}
            {tab === "register" && duplicateState === "taken" && (
              <small className="field-error">이미 사용 중인 닉네임입니다.</small>
            )}
          </label>
          <label>
            <span>비밀번호</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={4}
              maxLength={32}
              autoComplete={tab === "login" ? "current-password" : "new-password"}
              placeholder="4자 이상"
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button--ivory button--wide" disabled={busy}>
            {busy ? "확인하는 중…" : tab === "login" ? "로그인" : "회원가입"}
          </button>
        </form>
      </section>
    </main>
  );
}

function Lobby({
  user,
  matchmaking,
  onStartMatchmaking,
  onCancelMatchmaking,
  onShop,
  onProfile,
  notice,
  matchFoundGate,
}: {
  user: User;
  matchmaking: Matchmaking;
  onStartMatchmaking: (mode: Mode) => Promise<void>;
  onCancelMatchmaking: () => Promise<void>;
  onShop: () => void;
  onProfile: () => void;
  notice: string;
  matchFoundGate: MatchFoundGate | null;
}) {
  const [mode, setMode] = useState<Mode>("afternoon");
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [matchError, setMatchError] = useState("");
  const queued = matchmaking.state === "queued";
  const selectedMode = queued ? matchmaking.mode : mode;

  const begin = async () => {
    setMatchingBusy(true);
    setMatchError("");
    try {
      await onStartMatchmaking(mode);
    } catch (requestError) {
      setMatchError(requestError instanceof Error ? requestError.message : "매칭을 시작하지 못했습니다.");
    } finally {
      setMatchingBusy(false);
    }
  };

  const cancel = async () => {
    setMatchingBusy(true);
    setMatchError("");
    try {
      await onCancelMatchmaking();
    } catch (requestError) {
      setMatchError(requestError instanceof Error ? requestError.message : "매칭을 취소하지 못했습니다.");
    } finally {
      setMatchingBusy(false);
    }
  };

  return (
    <main className="scene scene--app">
      <TopBar user={user} onProfile={onProfile} matchmaking={matchmaking} />
      <div className="main-lobby-shell">
        <section className="main-lobby-hero">
          <div className="main-lobby-dealer" aria-hidden="true">
            <span />
            <img src="/dealer-lobby.png" alt="" />
          </div>
          <div className="main-lobby-copy">
            <h1>메인로비</h1>
          </div>
          <button className="shop-banner shop-banner--lobby" onClick={onShop}>
            <span className="shop-banner__moon" aria-hidden="true">☾</span>
            <span><strong>벨벳 상점</strong></span>
            <b aria-hidden="true">→</b>
          </button>
        </section>
        {notice && <div className="lobby-notice" role="status">{notice}</div>}
        <section className="league-match-panel velvet-panel">
          <div className="league-panel-heading">
            <h2>리그 선택</h2>
            {queued && <span className="matching-live"><i /> 매칭 유지 중</span>}
          </div>
          <div className="league-card-grid" role="radiogroup" aria-label="리그 선택">
            {(Object.keys(MODES) as Mode[]).map((item) => (
              <button
                type="button"
                role="radio"
                aria-checked={selectedMode === item}
                key={item}
                className={`league-card league-card--${item} ${selectedMode === item ? "is-active" : ""}`}
                onClick={() => setMode(item)}
                disabled={queued}
              >
                <span>{MODES[item].eyebrow}</span>
                <strong>{MODES[item].label}</strong>
              </button>
            ))}
          </div>
          <div className={`match-console ${queued ? "is-matching" : "is-idle"}`}>
            {queued && (
              <div className="match-console__status" aria-live="polite">
                <span>{MODES[matchmaking.mode].label} 리그 탐색 중</span>
                <span className="match-console__timer">
                  <strong>{formatElapsed(matchmaking.elapsedSeconds)}</strong>
                  <small>예상 대기시간: ~1분</small>
                </span>
                <small className="match-console__waiting-count">대기 인원 {matchmaking.waitingCount}/4</small>
              </div>
            )}
            <div className="match-console__actions">
              {!queued && (
                <p className={`match-stake-note ${user.level < MODES[mode].minLevel ? "is-locked" : ""}`}>
                  <strong>{MODES[mode].tier}</strong>
                  <span>{MODES[mode].description}</span>
                </p>
              )}
              <button
                className="button button--gold button--large"
                onClick={() => void begin()}
                disabled={queued || matchingBusy || user.level < MODES[mode].minLevel}
              >
                {matchingBusy && !queued
                  ? "매칭 요청 중…"
                  : queued
                    ? `매칭 중 ${formatElapsed(matchmaking.elapsedSeconds)} · ${matchmaking.waitingCount}/4`
                    : "매칭 시작"}
              </button>
              {queued && <button className="button button--ghost" onClick={() => void cancel()} disabled={matchingBusy}>매칭 취소</button>}
            </div>
          </div>
          {matchError && <p className="form-error match-error" role="alert">{matchError}</p>}
        </section>
      </div>
      <MatchFoundOverlay gate={matchFoundGate} />
    </main>
  );
}

function MatchLoadingScreen({
  matchmaking,
}: {
  matchmaking: Extract<Matchmaking, { state: "loading" }>;
}) {
  const { room, loadedCount, humanCount, loadedPlayerIds } = matchmaking;
  return (
    <main className="scene match-loading-scene">
      <header className="match-loading-header">
        <Mark compact />
        <div>
          <p className="eyebrow">LEAGUE MATCH FOUND</p>
          <h1>{MODES[matchmaking.mode].label} 리그</h1>
        </div>
        <span>{loadedCount} / {humanCount} LOADED</span>
      </header>
      <section className="match-loading-content">
        <div className="match-player-grid" data-count={room.players.length}>
          {room.players.map((player, index) => {
            const loaded = player.isBot || loadedPlayerIds.includes(player.id);
            return (
              <article className={loaded ? "is-loaded" : ""} key={player.id}>
                <span className="match-seat-number">0{index + 1}</span>
                <Avatar image={player.iconImage} name={player.nickname} level={player.level} frameTier={player.frameTier} size="lg" />
                <div>
                  <small>{player.isBot ? botTierLabel(matchmaking.mode) : `LEVEL ${player.level}`}</small>
                  <strong>{player.nickname}</strong>
                  <em>{loaded ? "LOADED" : "CONNECTING…"}</em>
                </div>
              </article>
            );
          })}
        </div>
        <div className="match-loading-progress" role="status">
          <span>모든 플레이어의 준비 신호를 확인하고 있습니다.</span>
          <i><b style={{ transform: `scaleX(${humanCount > 0 ? loadedCount / humanCount : 1})` }} /></i>
        </div>
      </section>
    </main>
  );
}

function PlayingCard({
  card,
  playable = false,
  compact = false,
  final = false,
  onClick,
}: {
  card: Card;
  playable?: boolean;
  compact?: boolean;
  final?: boolean;
  onClick?: () => void;
}) {
  const red = card.suit === "hearts" || card.suit === "diamonds" || card.jokerKind === "color";
  const label = card.suit === "joker" ? "JOKER" : card.rank;
  return (
    <button
      className={`playing-card ${red ? "is-red" : ""} ${playable ? "is-playable" : ""} ${compact ? "is-compact" : ""} ${final ? "is-final-card" : ""} ${card.suit === "joker" ? `is-joker is-joker--${card.jokerKind ?? "black"}` : ""}`}
      onClick={onClick}
      disabled={!onClick}
      aria-label={`${card.suit === "joker" ? `${card.jokerKind === "color" ? "컬러" : "흑백"} 조커` : `${label} ${SUIT_SYMBOL[card.suit]}`} 카드${playable ? ", 낼 수 있음" : ""}`}
    >
      <span>{label}</span><b>{card.suit === "joker" ? "JOKER" : SUIT_SYMBOL[card.suit]}</b><small>{label}</small>
    </button>
  );
}

function OpponentCards({ count, oneCard = false }: { count: number; oneCard?: boolean }) {
  return (
    <span className={`opponent-cards ${oneCard ? "is-one-card" : ""}`} aria-label={`카드 ${count}장`}>
      {Array.from({ length: Math.min(12, count) }, (_, index) => (
        <i key={index} aria-hidden="true" />
      ))}
    </span>
  );
}

function HandCardBack() {
  return <div className="hand-card-back" aria-label="파산으로 뒤집힌 카드"><span>MV</span></div>;
}

function GameTable({
  user,
  game,
  seconds,
  sending,
  onPlay,
  onDraw,
  onEndTurn,
}: {
  user: User;
  game: PublicGame;
  seconds: number;
  sending: boolean;
  onPlay: (cardId: string) => void;
  onDraw: () => void;
  onEndTurn: () => void;
}) {
  const gameReady = game.gameReady !== false;
  const myTurn = gameReady && game.activePlayerId === game.myPlayerId;
  const playable = new Set(game.playableCardIds);
  const myIndex = Math.max(0, game.players.findIndex((player) => player.id === game.myPlayerId));
  const orderedPlayers = game.players.map(
    (_, index) => game.players[(myIndex + index) % game.players.length],
  );
  const positions =
    orderedPlayers.length === 2
      ? ["south", "north"]
      : orderedPlayers.length === 3
        ? ["south", "east", "west"]
        : ["south", "east", "north", "west"];
  const me = game.players.find((player) => player.id === game.myPlayerId);
  const activePlayer = game.players.find((player) => player.isActive);
  const canDraw =
    myTurn &&
    game.phase === "playing" &&
    game.turnCardsPlayed === 0;
  const canEnd = gameReady && myTurn && game.turnCardsPlayed > 0;

  return (
    <main className="scene scene--game">
      <header className="gamebar">
        <Mark compact />
        <div className="gamebar__turn"><small>TURN</small><strong>{game.turnNumber}</strong></div>
        <div className="gamebar__room">
          <small>{MODES[game.mode].label} · {game.roomCode}</small><strong>{game.roomTitle}</strong>
        </div>
        <div className={`gamebar__announcer ${myTurn ? "is-my-turn" : ""}`}>
          {!gameReady
            ? "서버 시작 응답 수신 중…"
            : sending
              ? "서버 판정 중…"
              : `${myTurn ? "나" : activePlayer?.nickname ?? "상대"}의 차례입니다`}
        </div>
        <div className="turn-direction" aria-label={`공격 방향: ${game.direction === -1 ? "시계 방향" : "반시계 방향"}`}>
          <span>공격 방향</span>
          <b aria-hidden="true">{game.direction === -1 ? "↻" : "↺"}</b>
        </div>
        <div className="gamebar__controls">
          <VelvetAmount value={user.velvet} />
        </div>
      </header>
      <section className="game-stage">
        {game.phase === "finished" && game.winnerId && (
          <div className="final-card-finish" role="status">
            <div className="final-card-flight"><PlayingCard card={game.topCard} compact final /></div>
            <EnglishWordmark compact />
          </div>
        )}
        <div className="game-table">
          <div className="game-table__felt">
            <div className="pile-zone">
              <button
                className={`draw-pile ${canDraw && playable.size === 0 ? "is-ready" : ""} ${canDraw && playable.size > 0 ? "is-optional" : ""}`}
                onClick={canDraw ? onDraw : undefined}
                disabled={!canDraw || sending}
              >
                <span>MV</span><small>{game.drawCount}장</small>
              </button>
              <div className="played-card-arrival" key={game.topCard.id}>
                <PlayingCard card={game.topCard} compact final={game.phase === "finished"} />
              </div>
            </div>
            {game.pendingDraw > 0 && <div className="attack-counter"><span>누적 공격</span><strong>+{game.pendingDraw}</strong></div>}
            {game.actionEffectSeq > 0 && game.actionEffectText && (
              <div className="table-action-effect" key={game.actionEffectSeq} role="status">
                {game.actionEffectText}
              </div>
            )}
          </div>
          {orderedPlayers.map((player, index) =>
            player ? (
              <article key={player.id} className={`game-seat game-seat--${positions[index]} ${player.isActive ? "is-active" : ""} ${player.oneCard && !player.bankrupt ? "is-one-card" : ""} ${game.phase === "finished" && game.winnerId === player.id ? "is-finisher" : ""} ${player.bankrupt ? "is-bankrupt" : ""}`}>
                <Avatar image={player.iconImage} name={player.nickname} level={player.level} frameTier={player.frameTier} />
                <div className="game-seat__identity">
                  <span>{player.id === game.myPlayerId ? "ME" : player.isBot ? "BOT" : `Lv. ${player.level}`}</span>
                  <strong>{player.nickname}</strong>
                  {player.bankrupt ? <small>파산</small> : player.id === game.myPlayerId ? <small>내 좌석</small> : <OpponentCards count={player.handCount} oneCard={player.oneCard} />}
                </div>
              </article>
            ) : null,
          )}
        </div>
        <div className={`hand-area ${seconds <= 5 ? "is-urgent" : ""} ${me?.oneCard ? "is-one-card" : ""} ${me?.bankrupt ? "is-bankrupt" : ""}`}>
          <div className="hand-timer-track" aria-label={`남은 시간 ${Math.max(0, seconds)}초`}>
            <span style={{ transform: `scaleX(${Math.max(0, seconds) / 15})` }} />
          </div>
          <div className="hand-meta">
            <span>
              {!gameReady
                ? "첫 차례와 15초 타이머를 서버에서 준비하고 있습니다."
                : myTurn
                  ? canEnd
                    ? "카드를 더 내거나 턴을 종료하세요."
                    : playable.size === 0
                      ? "낼 카드가 없습니다. 연두빛 덱을 눌러 한 장을 받고 턴을 종료하세요."
                      : "카드를 내거나 얇게 빛나는 덱에서 한 장을 받을 수 있습니다."
                : me?.bankrupt
                  ? "파산 처리되어 손패가 공개되지 않습니다"
                  : "상대의 선택을 기다리는 중"}
            </span>
            <div>
              {canEnd && <button className="button button--ivory button--small" onClick={onEndTurn} disabled={sending}>턴 종료</button>}
            </div>
          </div>
          <div className="hand-cards" role="list" aria-label="내 손패">
            {game.myHand.map((card, index) => (
              <div className="hand-card-wrap" key={card.id} style={{ zIndex: index, "--card-index": index } as CSSProperties} role="listitem">
                {me?.bankrupt ? (
                  <HandCardBack />
                ) : (
                  <PlayingCard
                    card={card}
                    playable={gameReady && myTurn && playable.has(card.id)}
                    onClick={gameReady && myTurn && playable.has(card.id) && !sending ? () => onPlay(card.id) : undefined}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

function ResultScreen({
  user,
  result,
  myPlayerId,
  returnStatus,
}: {
  user: User;
  result: GameResult;
  myPlayerId: string | null;
  returnStatus: string;
}) {
  const mine = result.entries.find((entry) => entry.playerId === myPlayerId);
  return (
    <main className="scene scene--app">
      <TopBar user={user} />
      <section className="result-shell">
        <p className="eyebrow">GAME SETTLED</p>
        <div className={`result-emblem ${mine?.won ? "is-win" : ""}`}><span>{mine?.won ? "♛" : "♠"}</span></div>
        <h1>{mine?.won ? "밤의 주인이 되었습니다." : mine?.bankrupt ? "파산했습니다." : "이번 밤은 여기까지입니다."}</h1>
        <p>{MODES[result.mode].label} 리그 · 보상 정산 완료</p>
        {mine && (
          <div className="reward-strip">
            <div><small>RESULT</small><strong>{mine.won ? "WIN" : "LOSE"}</strong></div>
            <div>
              <small>XP CHANGE</small>
              <strong className={`xp-change ${mine.xpEarned < 0 ? "is-negative" : "is-positive"}`}>
                {formatSignedXp(mine.xpEarned)} XP
                {mine.xpBonus > 0 && <em> (보너스 +{mine.xpBonus})</em>}
                {(mine.xpProtected ?? 0) > 0 && <em> (손실 보호 +{mine.xpProtected})</em>}
              </strong>
              <span>Lv. {mine.levelBefore} → Lv. {mine.levelAfter}</span>
            </div>
            <div>
              <small>VELVET</small>
              <strong><VelvetAmount value={mine.velvetBase} signed /> {mine.velvetBonus > 0 && <em>(+{formatVelvet(mine.velvetBonus)})</em>}</strong>
            </div>
          </div>
        )}
        <div className="result-ranking velvet-panel">
          {[...result.entries].sort((a, b) => a.place - b.place).map((entry) => (
            <div key={entry.playerId}>
              <span>{entry.place}</span>
              <strong>{entry.nickname}</strong>
              <small>{entry.won ? "WINNER" : "LOSER"}</small>
              <em>
                <VelvetAmount value={entry.velvetEarned} signed />
                <b className={`xp-change ${entry.xpEarned < 0 ? "is-negative" : "is-positive"}`}>
                  {formatSignedXp(entry.xpEarned)} XP
                </b>
              </em>
            </div>
          ))}
        </div>
        <div className="result-return-status" role="status"><span className="status-pulse" />{returnStatus}</div>
      </section>
    </main>
  );
}

function Shop({
  user,
  icons,
  boosts,
  matchmaking,
  busy,
  onBack,
  onBuy,
  onBuyBoost,
  onProfile,
  matchFoundGate,
}: {
  user: User;
  icons: UserIcon[];
  boosts: BoostProduct[];
  matchmaking: Matchmaking;
  busy: boolean;
  onBack: () => void;
  onBuy: (iconId: string) => void;
  onBuyBoost: (boostId: string) => void;
  onProfile: () => void;
  matchFoundGate: MatchFoundGate | null;
}) {
  const [tab, setTab] = useState<"icons" | "boosts">("icons");
  const [rankingOpen, setRankingOpen] = useState(false);
  const [ranking, setRanking] = useState<RankingPlayer[]>([]);
  const [rankingBusy, setRankingBusy] = useState(false);
  const [rankingError, setRankingError] = useState("");

  const openRanking = async () => {
    setRankingOpen(true);
    setRankingBusy(true);
    setRankingError("");
    try {
      const data = await api<{ players: RankingPlayer[] }>("ranking");
      setRanking(data.players);
    } catch (requestError) {
      setRankingError(
        requestError instanceof Error
          ? requestError.message
          : "랭킹을 불러오지 못했습니다.",
      );
    } finally {
      setRankingBusy(false);
    }
  };

  return (
    <main className="scene scene--app">
      <TopBar user={user} onProfile={onProfile} matchmaking={matchmaking} />
      <section className="shop-shell">
        <div className="section-heading">
          <div><p className="eyebrow">VELVET BOUTIQUE</p><h1>벨벳 상점</h1></div>
          <button className="button button--ghost" onClick={onBack}>← 돌아가기</button>
        </div>
        <div className="shop-tabs" role="tablist" aria-label="벨벳 상점 분류">
          <button className={tab === "icons" ? "is-active" : ""} onClick={() => setTab("icons")} role="tab">아이콘</button>
          <button className={tab === "boosts" ? "is-active" : ""} onClick={() => setTab("boosts")} role="tab">부스트</button>
        </div>
        {tab === "icons" ? (
          <div className="shop-scrollbox" tabIndex={0} aria-label="판매 아이콘 목록">
            <div className="shop-product-list">
              {icons.map((icon) => (
                <article className="shop-product velvet-panel" key={icon.id}>
                  <Avatar image={icon.image} name={icon.name} size="lg" />
                  <div className="shop-product__copy">
                    <p className="eyebrow">PLAYER ICON</p>
                    <h2>{icon.name}</h2>
                    <span className="bonus-pill">{icon.description}</span>
                  </div>
                  <div className="shop-product__price">
                    <VelvetAmount value={icon.price} />
                    <button
                      className={`button ${icon.owned ? "button--outline" : "button--gold"}`}
                      disabled={icon.owned || user.velvet - user.reservedVelvet < icon.price || busy}
                      onClick={() => onBuy(icon.id)}
                    >
                      {icon.equipped ? "장착 중" : icon.owned ? "보유 중" : "구매"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <section className="level-frame-guide">
              <div className="level-frame-guide__heading">
                <div><p className="eyebrow">LEVEL FRAME</p><h2>10레벨 단위 테두리</h2><p>100레벨 이후에는 월식 테두리가 유지됩니다.</p></div>
                <button className="button button--outline button--small ranking-open-button" onClick={() => void openRanking()}>
                  랭킹
                </button>
              </div>
              <div className="level-frame-grid">
                {LEVEL_FRAME_NAMES.map((name, index) => (
                  <div key={name}>
                    <Avatar image={user.equippedIconImage} name={name} level={index === 0 ? 1 : index * 10} />
                    <span>{index === 10 ? "Lv.100+" : `Lv.${index === 0 ? 1 : index * 10}`}</span><strong>{name}</strong>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="boost-grid shop-scrollbox" tabIndex={0} aria-label="판매 부스트 목록">
            {boosts.map((boost) => (
              <article className="boost-card velvet-panel" key={boost.id}>
                <img
                  className="boost-card__image"
                  src={boost.image}
                  alt=""
                  aria-hidden="true"
                />
                <div>
                  <p className="eyebrow">{boost.kind === "xp" ? "XP" : "VELVET"} BOOST · {boost.games} GAMES</p>
                  <h2>{boost.name}</h2>
                  <p>{boost.description} · Lv.{boost.maxLevel} 이하 구매 가능</p>
                  {boost.activeGames > 0 && <span className="bonus-pill">현재 {boost.activeGames}판 남음</span>}
                </div>
                <div className="shop-product__price">
                  <VelvetAmount value={boost.price} />
                  <button
                    className="button button--gold"
                    disabled={!boost.canPurchase || user.velvet - user.reservedVelvet < boost.price || busy}
                    onClick={() => onBuyBoost(boost.id)}
                  >
                    {boost.eligible ? "구매" : "레벨 초과"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {rankingOpen && (
        <div className="settings-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setRankingOpen(false);
        }}>
          <section className="settings-modal ranking-modal velvet-panel" role="dialog" aria-modal="true" aria-labelledby="ranking-title">
            <div className="ranking-modal__heading">
              <div><p className="eyebrow">TOP PLAYERS</p><h2 id="ranking-title">XP 랭킹</h2></div>
              <button className="icon-button" onClick={() => setRankingOpen(false)} aria-label="랭킹 닫기">닫기</button>
            </div>
            {rankingBusy ? (
              <div className="ranking-loading" role="status">랭킹을 불러오는 중…</div>
            ) : rankingError ? (
              <p className="form-error" role="alert">{rankingError}</p>
            ) : (
              <div className="ranking-list">
                {ranking.map((player) => (
                  <article key={`${player.rank}-${player.nickname}`} className={player.rank <= 3 ? `is-top-${player.rank}` : ""}>
                    <span className="ranking-position">{player.rank}</span>
                    <Avatar image={player.iconImage} name={player.nickname} level={player.level} size="sm" />
                    <div><strong>{player.nickname}</strong><small>Lv. {player.level}</small></div>
                    <b>{formatVelvet(player.xp)} XP</b>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      <MatchFoundOverlay gate={matchFoundGate} />
    </main>
  );
}

function Profile({
  user,
  icons,
  boosts,
  matchmaking,
  busy,
  backLabel,
  onBack,
  onEquip,
  onEquipFrame,
  onSaveSettings,
  onLogout,
  matchFoundGate,
}: {
  user: User;
  icons: UserIcon[];
  boosts: BoostProduct[];
  matchmaking: Matchmaking;
  busy: boolean;
  backLabel: string;
  onBack: () => void;
  onEquip: (iconId: string) => void;
  onEquipFrame: (frameTier: number) => void;
  onSaveSettings: (musicVolume: number) => Promise<void>;
  onLogout: () => void;
  matchFoundGate: MatchFoundGate | null;
}) {
  const [tab, setTab] = useState<"frames" | "icons" | "boosts">("frames");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulebookOpen, setRulebookOpen] = useState(false);
  const [draftVolume, setDraftVolume] = useState(user.musicVolume);
  const [savingSettings, setSavingSettings] = useState(false);
  const owned = icons.filter((icon) => icon.owned);
  const ownedBoosts = boosts.filter((boost) => boost.owned);
  const unlockedFrameTier = user.highestFrameTier;

  const saveSettings = async () => {
    setSavingSettings(true);
    try {
      await onSaveSettings(draftVolume);
      setSettingsOpen(false);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <main className="scene scene--app">
      <TopBar user={user} matchmaking={matchmaking} />
      <section className="profile-shell">
        <div className="section-heading profile-heading">
          <p className="eyebrow">MY PROFILE</p>
          <button className="button button--ghost" onClick={onBack}>← {backLabel}</button>
        </div>
        <div className="profile-summary velvet-panel">
          <Avatar image={user.equippedIconImage} name={user.nickname} level={user.level} frameTier={user.equippedFrameTier} size="lg" />
          <div className="profile-summary__identity">
            <small>Lv. {user.level} · {LEVEL_FRAME_NAMES[user.equippedFrameTier - 1]} 테두리</small>
            <h2>{user.nickname}</h2>
            <VelvetAmount value={user.velvet} />
          </div>
          <div className="profile-level">
            <span><b>{user.xp % 100}</b> / 100 XP</span>
            <i><b style={{ transform: `scaleX(${(user.xp % 100) / 100})` }} /></i>
            <small>다음 레벨까지 {100 - (user.xp % 100)} XP</small>
          </div>
          <div className="profile-summary__actions">
            <button className="button button--outline" onClick={() => { setDraftVolume(user.musicVolume); setSettingsOpen(true); }}>설정</button>
            <button className="button button--outline" onClick={() => setRulebookOpen(true)}>룰북</button>
            <button className="button button--ghost" onClick={onLogout}>종료</button>
          </div>
        </div>
        <div className="profile-tabs" role="tablist" aria-label="보유 항목">
          <button className={tab === "frames" ? "is-active" : ""} onClick={() => setTab("frames")} role="tab">레벨 테두리</button>
          <button className={tab === "icons" ? "is-active" : ""} onClick={() => setTab("icons")} role="tab">아이콘</button>
          <button className={tab === "boosts" ? "is-active" : ""} onClick={() => setTab("boosts")} role="tab">부스트</button>
        </div>
        <div className="profile-collection-scroll" tabIndex={0}>
        {tab === "frames" && (
          <div className="owned-frame-grid">
            {LEVEL_FRAME_NAMES.map((name, index) => {
              const tier = index + 1;
              const unlocked = tier <= unlockedFrameTier;
              const requiredLevel = index === 0 ? 1 : index * 10;
              return (
                <article className={`${unlocked ? "" : "is-locked"} ${user.equippedFrameTier === tier ? "is-equipped" : ""}`} key={name}>
                  <Avatar image={user.equippedIconImage} name={name} level={requiredLevel} frameTier={tier} size="lg" />
                  <div><strong>{name}</strong><span>{unlocked ? `Lv.${requiredLevel} 달성 · 보유 중` : `Lv.${requiredLevel} 달성 시 획득`}</span></div>
                  <button onClick={() => onEquipFrame(tier)} disabled={!unlocked || user.equippedFrameTier === tier || busy}>
                    {user.equippedFrameTier === tier ? "장착 중" : unlocked ? "장착" : "미획득"}
                  </button>
                </article>
              );
            })}
          </div>
        )}
        {tab === "icons" && (
          <div className="owned-icon-grid">
            {owned.map((icon) => (
              <article className={icon.equipped ? "is-equipped" : ""} key={icon.id}>
                <Avatar image={icon.image} name={icon.name} level={user.level} frameTier={user.equippedFrameTier} size="lg" />
                <div><strong>{icon.name}</strong><span>{icon.description}</span></div>
                <button onClick={() => onEquip(icon.id)} disabled={icon.equipped || busy}>{icon.equipped ? "장착 중" : "장착"}</button>
              </article>
            ))}
          </div>
        )}
        {tab === "boosts" && (
          <div className="owned-boost-grid">
            {ownedBoosts.length === 0 ? (
              <div className="profile-empty velvet-panel"><strong>보유한 부스트가 없습니다.</strong><span>벨벳 상점에서 부스트를 구매할 수 있습니다.</span></div>
            ) : ownedBoosts.map((boost) => (
              <article key={boost.id}>
                <img
                  className="boost-card__image"
                  src={boost.image}
                  alt=""
                  aria-hidden="true"
                />
                <div><strong>{boost.name}</strong><span>{boost.description}</span></div>
                <b>{boost.activeGames > 0 ? `${boost.activeGames}판 남음` : "사용 완료"}</b>
              </article>
            ))}
          </div>
        )}
        </div>
      </section>
      {settingsOpen && (
        <div className="settings-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSettingsOpen(false);
        }}>
          <section className="settings-modal velvet-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div><p className="eyebrow">PLAYER SETTINGS</p><h2 id="settings-title">설정</h2></div>
            <label className="volume-setting">
              <span><strong>배경음악 볼륨</strong><b>{draftVolume}%</b></span>
              <input type="range" min="0" max="100" step="1" value={draftVolume} onChange={(event) => setDraftVolume(Number(event.target.value))} />
              <small>0%로 설정하면 배경음악이 음소거됩니다.</small>
            </label>
            <div className="settings-modal__actions">
              <button className="button button--ghost" onClick={() => setSettingsOpen(false)}>취소</button>
              <button className="button button--ivory" onClick={() => void saveSettings()} disabled={savingSettings}>
                {savingSettings ? "저장 중…" : "저장"}
              </button>
            </div>
          </section>
        </div>
      )}
      {rulebookOpen && (
        <div className="settings-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setRulebookOpen(false);
        }}>
          <section className="settings-modal rulebook-modal velvet-panel" role="dialog" aria-modal="true" aria-labelledby="rulebook-title">
            <div><p className="eyebrow">TABLE RULES</p><h2 id="rulebook-title">원카드 룰북</h2></div>
            <ol>
              <li><b>1</b><span>한번에 한 장의 카드를 낼 수 있습니다. 가장 먼저 0장을 만들면 승리합니다!</span></li>
              <li><b>2</b><span>제시된 카드와 같은 모양과 숫자의 카드만 낼 수 있습니다. 같은 숫자는 여러 번 낼 수 있습니다.</span></li>
              <li><b>3</b><span>2와 에이스, 그리고 조커는 공격카드이고, 7은 방어카드입니다. 조커는 색상과 관계없이 어떤 카드 위에도 낼 수 있습니다.</span></li>
              <li><b>4</b><span>손패가 12장 이상이 되면 파산하여 패배합니다.</span></li>
              <li><b>5</b><span>J는 점프, K는 한 번 더, Q는 플레이어 순서 반대라는 특수효과를 가지고 있습니다.</span></li>
            </ol>
            <div className="settings-modal__actions">
              <button className="button button--ivory" onClick={() => setRulebookOpen(false)}>확인</button>
            </div>
          </section>
        </div>
      )}
      <MatchFoundOverlay gate={matchFoundGate} />
    </main>
  );
}

function ReturnCurtain() {
  return (
    <main className="scene return-curtain">
      <div><Mark /><EnglishWordmark /></div>
    </main>
  );
}

export default function GameApp() {
  const [screen, setScreen] = useState<Screen>("intro");
  const [user, setUser] = useState<User | null>(null);
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [game, setGame] = useState<PublicGame | null>(null);
  const [matchmaking, setMatchmaking] = useState<Matchmaking>({ state: "idle" });
  const [icons, setIcons] = useState<UserIcon[]>([]);
  const [boosts, setBoosts] = useState<BoostProduct[]>([]);
  const [audioVolume, setAudioVolume] = useState(35);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(15);
  const [returnStatus, setReturnStatus] = useState("대기 중 5초…");
  const [lobbyNotice, setLobbyNotice] = useState("");
  const [matchFoundGate, setMatchFoundGate] = useState<MatchFoundGate | null>(null);
  const audioRef = useRef<VelvetAudio | null>(null);
  const lastGameVersion = useRef<number | null>(null);
  const [previousScreen, setPreviousScreen] = useState<Screen>("lobby");
  const finishTransitioning = useRef(false);
  const loadedRoomId = useRef<string | null>(null);
  const matchmakingRef = useRef<Matchmaking>({ state: "idle" });
  const matchFoundRoomId = useRef<string | null>(null);
  const matchFoundTimers = useRef<number[]>([]);
  const startingGameRequest = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    let textInputFocused = false;
    let focusReleaseTimer: number | null = null;

    const isTextInput = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable);

    const updateViewportLayout = () => {
      if (textInputFocused) return;

      const width = window.innerWidth;
      const height = window.innerHeight;
      const phoneLandscape = width > height && height <= 540;

      root.dataset.viewportLayout = phoneLandscape ? "phone" : "canvas";
      root.style.setProperty(
        "--viewport-scale",
        String(Math.min(1, width / 1440, height / 900)),
      );
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!isTextInput(event.target)) return;
      textInputFocused = true;
      if (focusReleaseTimer !== null) {
        window.clearTimeout(focusReleaseTimer);
        focusReleaseTimer = null;
      }
    };
    const handleFocusOut = (event: FocusEvent) => {
      if (!isTextInput(event.target)) return;
      focusReleaseTimer = window.setTimeout(() => {
        if (isTextInput(document.activeElement)) return;
        textInputFocused = false;
        updateViewportLayout();
        focusReleaseTimer = null;
      }, 300);
    };

    updateViewportLayout();
    window.addEventListener("resize", updateViewportLayout);
    window.addEventListener("orientationchange", updateViewportLayout);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    return () => {
      window.removeEventListener("resize", updateViewportLayout);
      window.removeEventListener("orientationchange", updateViewportLayout);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      if (focusReleaseTimer !== null) window.clearTimeout(focusReleaseTimer);
      delete root.dataset.viewportLayout;
      root.style.removeProperty("--viewport-scale");
    };
  }, []);

  useEffect(() => {
    const toggleDesktopFullscreen = (event: KeyboardEvent) => {
      if (event.key !== "F11") return;
      const getCurrentWindow = window.__TAURI__?.window?.getCurrentWindow;
      if (!getCurrentWindow) return;
      event.preventDefault();
      const appWindow = getCurrentWindow();
      void appWindow
        .isFullscreen()
        .then((fullscreen) => appWindow.setFullscreen(!fullscreen))
        .catch(() => {
          // The browser version has no native window to control.
        });
    };
    window.addEventListener("keydown", toggleDesktopFullscreen);
    return () => window.removeEventListener("keydown", toggleDesktopFullscreen);
  }, []);

  const setScene = useCallback((next: Screen) => {
    setScreen(next);
    if (typeof window !== "undefined") window.history.replaceState(null, "", `#${next}`);
  }, []);

  const clearMatchFoundGate = useCallback(() => {
    matchFoundTimers.current.forEach((timer) => window.clearTimeout(timer));
    matchFoundTimers.current = [];
    matchFoundRoomId.current = null;
    setMatchFoundGate(null);
  }, []);

  const acceptMatchmaking = useCallback((next: Matchmaking) => {
    matchmakingRef.current = next;
    setMatchmaking(next);
    if (next.state === "loading") {
      setRoom(next.room);
      if (matchFoundRoomId.current !== next.room.id && loadedRoomId.current !== next.room.id) {
        matchFoundTimers.current.forEach((timer) => window.clearTimeout(timer));
        matchFoundTimers.current = [];
        matchFoundRoomId.current = next.room.id;
        setMatchFoundGate({ roomId: next.room.id, messageVisible: false, seconds: 5 });
        matchFoundTimers.current.push(window.setTimeout(() => {
          setMatchFoundGate({ roomId: next.room.id, messageVisible: true, seconds: 5 });
        }, 1_000));
        [4, 3, 2, 1].forEach((remaining, index) => {
          matchFoundTimers.current.push(window.setTimeout(() => {
            setMatchFoundGate({ roomId: next.room.id, messageVisible: true, seconds: remaining });
          }, 2_000 + index * 1_000));
        });
        matchFoundTimers.current.push(window.setTimeout(() => {
          setMatchFoundGate(null);
          matchFoundTimers.current = [];
          setScene("match-loading");
        }, 6_000));
      }
    } else if (next.state === "starting") {
      clearMatchFoundGate();
      setRoom(next.room);
      setGame(next.game);
      setScene(next.game.phase === "finished" ? "result" : "game");
    } else if (next.state === "idle") {
      clearMatchFoundGate();
    }
  }, [clearMatchFoundGate, setScene]);

  const loadAuthenticatedSession = useCallback(async () => {
    try {
      const data = await api<{
        user: User | null;
        currentRoom: RoomDetail | null;
        currentGame: PublicGame | null;
        matchmaking: Matchmaking;
      }>("bootstrap");
      if (!data.user) {
        setUser(null);
        setScene("account");
        return;
      }
      setUser(data.user);
      setAudioVolume(data.user.musicVolume);
      matchmakingRef.current = data.matchmaking;
      setMatchmaking(data.matchmaking);
      setRoom(data.currentRoom);
      setGame(data.currentGame);
      if (data.currentGame?.phase === "finished" && data.currentGame.result) {
        setScene("result");
      } else if (data.currentGame) {
        setScene("game");
      } else if (data.matchmaking.state === "loading") {
        acceptMatchmaking(data.matchmaking);
      } else {
        setScene("lobby");
      }
    } catch {
      setUser(null);
      setScene("account");
    }
  }, [acceptMatchmaking, setScene]);

  const enter = useCallback(async () => {
    try {
      await api("logout", { method: "POST" });
    } catch {
      // The account screen remains the safe entry point even if cleanup is delayed.
    }
    clearMatchFoundGate();
    setUser(null);
    setRoom(null);
    setGame(null);
    matchmakingRef.current = { state: "idle" };
    setMatchmaking({ state: "idle" });
    setIcons([]);
    setBoosts([]);
    setAudioVolume(35);
    setScene("account");
  }, [clearMatchFoundGate, setScene]);

  const refreshUser = useCallback(async () => {
    const data = await api<{ user: User }>("me");
    setUser(data.user);
  }, []);

  const refreshMatchmaking = useCallback(async () => {
    const data = await api<{ matchmaking: Matchmaking }>("matchmaking-status");
    acceptMatchmaking(data.matchmaking);
  }, [acceptMatchmaking]);

  const refreshGame = useCallback(async () => {
    if (!game) return;
    try {
      const data = await api<{ game: PublicGame }>("game-state", { payload: { gameId: game.id } });
      setGame(data.game);
      if (data.game.phase === "finished" && data.game.result && !finishTransitioning.current) {
        finishTransitioning.current = true;
        window.setTimeout(() => {
          void refreshUser();
          setScene("result");
          finishTransitioning.current = false;
        }, 760);
      }
    } catch (requestError) {
      if (
        requestError instanceof ApiRequestError &&
        ["room_not_found", "room_closed", "game_not_found"].includes(requestError.code)
      ) {
        setRoom(null);
        setGame(null);
        matchmakingRef.current = { state: "idle" };
        setMatchmaking({ state: "idle" });
        setLobbyNotice("매치 연결이 종료되어 메인로비로 돌아왔습니다.");
        setScene("lobby");
      }
    }
  }, [game, refreshUser, setScene]);

  const oneCardInProgress =
    screen === "game" &&
    game?.players.some((player) => player.oneCard && !player.bankrupt);
  const desiredBgmMode: BgmMode =
    screen === "game" ? (oneCardInProgress ? "one-card" : "game") : "lobby";

  useEffect(() => {
    const startAudio = () => {
      if (audioVolume <= 0) return;
      audioRef.current ??= new VelvetAudio();
      audioRef.current.setMode(desiredBgmMode);
      void audioRef.current
        .start()
        .then(() => audioRef.current?.setVolume(audioVolume))
        .catch(() => {
          // The next user gesture retries if the browser delayed audio access.
        });
    };
    window.addEventListener("pointerdown", startAudio, { once: true });
    return () => window.removeEventListener("pointerdown", startAudio);
  }, [audioVolume, desiredBgmMode]);

  useEffect(() => {
    audioRef.current?.setVolume(audioVolume);
  }, [audioVolume]);

  useEffect(() => {
    if (
      !user ||
      ["intro", "account", "game", "result", "returning"].includes(screen)
    ) return;
    const initial = window.setTimeout(() => void refreshMatchmaking(), 0);
    const timer = window.setInterval(() => void refreshMatchmaking(), 1_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [screen, user, refreshMatchmaking]);

  useEffect(() => {
    if (screen !== "match-loading" || matchmaking.state !== "loading") return;
    if (loadedRoomId.current === matchmaking.room.id) return;
    loadedRoomId.current = matchmaking.room.id;
    void api<{ matchmaking: Matchmaking }>("match-loaded", { method: "POST" })
      .then((data) => acceptMatchmaking(data.matchmaking))
      .catch(() => {
        loadedRoomId.current = null;
      });
  }, [screen, matchmaking, acceptMatchmaking]);

  useEffect(() => {
    if (screen !== "game" || !game || game.phase !== "playing" || game.gameReady !== false) {
      return;
    }
    if (startingGameRequest.current === game.id) return;
    startingGameRequest.current = game.id;
    void api<{ game: PublicGame }>("game-ready", {
      method: "POST",
      payload: {
        gameId: game.id,
        expectedVersion: game.version,
        requestId: newRequestId(),
      },
    })
      .then((data) => {
        setGame(data.game);
        void refreshUser();
      })
      .catch(() => {
        startingGameRequest.current = null;
        void refreshGame();
      });
  }, [screen, game, refreshGame, refreshUser]);

  useEffect(() => {
    matchmakingRef.current = matchmaking;
  }, [matchmaking]);

  useEffect(() => {
    const logoutOnLeave = () => {
      const url = new URL("/api/game", window.location.origin);
      url.searchParams.set("action", "logout");
      navigator.sendBeacon(
        url,
        new Blob(["{}"], { type: "application/json" }),
      );
    };
    window.addEventListener("pagehide", logoutOnLeave);
    return () => window.removeEventListener("pagehide", logoutOnLeave);
  }, []);

  useEffect(() => {
    if (screen !== "game" || !game || game.phase !== "playing") return;
    if (game.gameReady === false) {
      const resetTimer = window.setTimeout(() => setSeconds(15), 0);
      return () => window.clearTimeout(resetTimer);
    }
    const deadline = Date.parse(game.turnDeadline);
    const update = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1_000)));
    update();
    const timer = window.setInterval(update, 200);
    return () => window.clearInterval(timer);
  }, [screen, game]);

  useEffect(() => {
    if (screen !== "game" || !game || game.gameReady === false) return;
    const active = game.players.find((player) => player.id === game.activePlayerId);
    const timer = window.setTimeout(async () => {
      try {
        if (active?.isBot || Date.parse(game.turnDeadline) <= Date.now()) {
          await api("game-tick", {
            method: "POST",
            payload: { gameId: game.id, expectedVersion: game.version, requestId: newRequestId() },
          });
        }
      } catch {
        // The state refresh below handles version conflicts.
      }
      await refreshGame();
    }, active?.isBot ? 720 : 1_200);
    return () => window.clearTimeout(timer);
  }, [screen, game, refreshGame]);

  useEffect(() => {
    audioRef.current?.setMode(desiredBgmMode);
  }, [desiredBgmMode]);

  useEffect(() => {
    if (game && lastGameVersion.current !== null && game.version > lastGameVersion.current) audioRef.current?.cardSound();
    lastGameVersion.current = game?.version ?? null;
  }, [game]);

  useEffect(() => {
    if (screen !== "result" || !game?.result || !room) return;
    let cancelled = false;
    const startedAt = Date.now();
    const resetStatus = window.setTimeout(() => setReturnStatus("대기 중 5초…"), 0);
    const countdown = window.setInterval(() => {
      const remaining = Math.max(0, 5 - Math.floor((Date.now() - startedAt) / 1_000));
      setReturnStatus(remaining > 0 ? `대기 중 ${remaining}초…` : "서버 응답을 기다리는 중…");
    }, 250);
    let retryTimer = 0;
    const returnToLobby = async () => {
      if (cancelled) return;
      setReturnStatus("서버 응답을 기다리는 중…");
      try {
        await api("leave-finished-match", {
          method: "POST",
          payload: { roomId: room.id },
        });
        if (cancelled) return;
        await refreshUser();
      } catch (error) {
        const requestError = error as ApiRequestError;
        if (!["room_not_found", "room_closed", "not_room_player"].includes(requestError.code)) {
          if (!cancelled) retryTimer = window.setTimeout(returnToLobby, 1_500);
          return;
        }
      }
      if (cancelled) return;
      setRoom(null);
      setGame(null);
      matchmakingRef.current = { state: "idle" };
      setMatchmaking({ state: "idle" });
      setScene("returning");
    };
    const timer = window.setTimeout(returnToLobby, 5_000);
    return () => {
      cancelled = true;
      window.clearTimeout(resetStatus);
      window.clearInterval(countdown);
      window.clearTimeout(timer);
      window.clearTimeout(retryTimer);
    };
  }, [screen, game, room, refreshUser, setScene]);

  useEffect(() => {
    if (screen !== "returning") return;
    const timer = window.setTimeout(() => setScene("lobby"), 820);
    return () => window.clearTimeout(timer);
  }, [screen, setScene]);

  useEffect(() => () => {
    audioRef.current?.stop();
    matchFoundTimers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const startMatchmaking = async (mode: Mode) => {
    const data = await api<{ matchmaking: Matchmaking }>("start-matchmaking", {
      method: "POST",
      payload: { mode },
    });
    setLobbyNotice("");
    acceptMatchmaking(data.matchmaking);
  };

  const cancelMatchmaking = async () => {
    const data = await api<{ matchmaking: Matchmaking }>("cancel-matchmaking", {
      method: "POST",
    });
    acceptMatchmaking(data.matchmaking);
  };

  const gameAction = async (type: "play" | "draw" | "end", cardId?: string) => {
    if (!game) return;
    setBusy(true);
    try {
      const data = await api<{ game: PublicGame }>("game-action", {
        method: "POST",
        payload: {
          gameId: game.id,
          expectedVersion: game.version,
          requestId: newRequestId(),
          type,
          cardId,
        },
      });
      setGame(data.game);
      if (data.game.phase === "finished" && !finishTransitioning.current) {
        finishTransitioning.current = true;
        window.setTimeout(() => {
          void refreshUser();
          setScene("result");
          finishTransitioning.current = false;
        }, 760);
      }
    } finally {
      setBusy(false);
    }
  };

  const openShop = async () => {
    setPreviousScreen(screen);
    const data = await api<{ icons: UserIcon[]; boosts: BoostProduct[]; user: User }>("store");
    setIcons(data.icons);
    setBoosts(data.boosts);
    setUser(data.user);
    setScene("shop");
  };

  const openProfile = async () => {
    setPreviousScreen(screen);
    const data = await api<{ icons: UserIcon[]; boosts: BoostProduct[]; user: User }>("store");
    setIcons(data.icons);
    setBoosts(data.boosts);
    setUser(data.user);
    setScene("profile");
  };

  const equipFrame = async (frameTier: number) => {
    setBusy(true);
    try {
      const data = await api<{ icons: UserIcon[]; boosts: BoostProduct[]; user: User }>("equip-frame", {
        method: "POST",
        payload: { frameTier },
      });
      setIcons(data.icons);
      setBoosts(data.boosts);
      setUser(data.user);
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (musicVolume: number) => {
    const data = await api<{ user: User }>("update-settings", {
      method: "POST",
      payload: { musicVolume },
    });
    setUser(data.user);
    setAudioVolume(data.user.musicVolume);
    if (data.user.musicVolume > 0) {
      audioRef.current ??= new VelvetAudio();
      await audioRef.current.start();
      audioRef.current.setVolume(data.user.musicVolume);
    }
  };

  const shopAction = async (action: "buy-icon" | "equip-icon", iconId: string) => {
    setBusy(true);
    try {
      const data = await api<{ icons: UserIcon[]; boosts: BoostProduct[]; user: User }>(action, { method: "POST", payload: { iconId } });
      setIcons(data.icons);
      setBoosts(data.boosts);
      setUser(data.user);
    } finally {
      setBusy(false);
    }
  };

  const buyBoost = async (boostId: string) => {
    setBusy(true);
    try {
      const data = await api<{ icons: UserIcon[]; boosts: BoostProduct[]; user: User }>("buy-boost", {
        method: "POST",
        payload: { boostId },
      });
      setIcons(data.icons);
      setBoosts(data.boosts);
      setUser(data.user);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await api("logout", { method: "POST" });
    clearMatchFoundGate();
    setUser(null);
    setRoom(null);
    setGame(null);
    matchmakingRef.current = { state: "idle" };
    setMatchmaking({ state: "idle" });
    setIcons([]);
    setBoosts([]);
    setAudioVolume(35);
    setScene("account");
  };

  const exitGame = async () => {
    const nativeExit = window.__TAURI__?.process?.exit;
    if (nativeExit) {
      await nativeExit(0);
      return;
    }
    const getCurrentWindow = window.__TAURI__?.window?.getCurrentWindow;
    if (getCurrentWindow) {
      await getCurrentWindow().close();
      return;
    }
    window.close();
  };

  if (screen === "intro") return <Intro onReady={enter} />;
  if (screen === "account" || !user) {
    return <Account onAuthenticated={loadAuthenticatedSession} onExit={exitGame} />;
  }
  if (screen === "lobby") {
    return (
      <Lobby
        user={user}
        matchmaking={matchmaking}
        onStartMatchmaking={startMatchmaking}
        onCancelMatchmaking={cancelMatchmaking}
        onShop={openShop}
        onProfile={openProfile}
        notice={lobbyNotice}
        matchFoundGate={matchFoundGate}
      />
    );
  }
  if (screen === "match-loading" && matchmaking.state === "loading") {
    return <MatchLoadingScreen matchmaking={matchmaking} />;
  }
  if (screen === "game" && game) {
    return <GameTable user={user} game={game} seconds={seconds} sending={busy} onPlay={(cardId) => gameAction("play", cardId)} onDraw={() => gameAction("draw")} onEndTurn={() => gameAction("end")} />;
  }
  if (screen === "result" && game?.result) {
    return (
      <ResultScreen
        user={user}
        result={game.result}
        myPlayerId={game.myPlayerId}
        returnStatus={returnStatus}
      />
    );
  }
  if (screen === "returning") return <ReturnCurtain />;
  if (screen === "shop") {
    return (
      <Shop
        user={user}
        icons={icons}
        boosts={boosts}
        matchmaking={matchmaking}
        busy={busy}
        onBack={() => setScene(previousScreen === "shop" ? "lobby" : previousScreen)}
        onBuy={(iconId) => shopAction("buy-icon", iconId)}
        onBuyBoost={buyBoost}
        onProfile={openProfile}
        matchFoundGate={matchFoundGate}
      />
    );
  }
  if (screen === "profile") {
    return (
      <Profile
        user={user}
        icons={icons}
        boosts={boosts}
        matchmaking={matchmaking}
        busy={busy}
        backLabel={previousScreen === "shop" ? "벨벳 상점" : "메인로비"}
        onBack={() => setScene(previousScreen === "shop" ? "shop" : "lobby")}
        onEquip={(iconId) => shopAction("equip-icon", iconId)}
        onEquipFrame={equipFrame}
        onSaveSettings={saveSettings}
        onLogout={logout}
        matchFoundGate={matchFoundGate}
      />
    );
  }
  return <ReturnCurtain />;
}
