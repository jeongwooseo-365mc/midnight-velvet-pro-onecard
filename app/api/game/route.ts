import { env } from "cloudflare:workers";
import {
  applyAutomaticTurn,
  applyPlayerAction,
  createInitialState,
  levelForXp,
  readyGameStart,
  redactState,
  type GameState,
  type Mode,
  type PlayerAction,
} from "../../../server/game-engine";
import {
  botCountForMatch,
  botNickname,
  shouldStartMatch,
} from "../../../shared/matchmaking-policy";
import {
  minimumLevelForMode,
  minimumXpForMode,
  velvetRewardForResult,
  xpRewardForResult,
} from "../../../shared/reward-policy";
import {
  frameTierForLevel,
  retainedFrameTier,
} from "../../../shared/frame-policy";
import {
  BOOSTS,
  activeBoostBonusBps,
  boostForId,
  hasActiveBoostKind,
  type BoostActivity,
} from "../../../shared/boost-policy";

export const dynamic = "force-dynamic";

type DbUser = {
  id: string;
  nickname: string;
  nickname_key: string;
  password: string;
  velvet: number;
  xp: number;
  equipped_icon_id: string;
  equipped_frame_tier: number;
  highest_frame_tier: number;
  music_volume: number;
  created_at: string;
  updated_at: string;
};

type DbRoom = {
  id: string;
  code: string;
  title: string;
  mode: Mode;
  host_user_id: string;
  host_nickname: string;
  status: "waiting" | "loading" | "starting" | "playing" | "closing";
  max_players: number;
  game_id: string | null;
  host_heartbeat_at: string | null;
  ready_deadline_at: string | null;
  created_at: string;
  updated_at: string;
};

type DbRoomPlayer = {
  room_id: string;
  player_id: string;
  user_id: string | null;
  nickname: string;
  icon_id: string;
  icon_image: string;
  level: number;
  frame_tier: number;
  is_bot: number;
  ready: number;
  seat_no: number;
  joined_at: string;
};

type DbGame = {
  id: string;
  room_id: string;
  mode: Mode;
  status: "playing" | "finished" | "abandoned";
  version: number;
  turn_number: number;
  active_player_id: string | null;
  state_json: string;
  pot: number;
  started_at: string;
  finished_at: string | null;
};

type DbIcon = {
  id: string;
  name: string;
  description: string;
  image: string;
  price: number;
  velvet_bonus_bps: number;
  xp_bonus_bps: number;
  loss_protection_bps: number;
  active: number;
};

type DbBoost = {
  user_id: string;
  boost_id: string;
  remaining_games: number;
  purchased_at: string;
  updated_at: string;
};

type DbMatchQueue = {
  user_id: string;
  mode: Mode;
  queued_at: string;
  heartbeat_at: string;
  claim_id: string | null;
};

type DbMatchLoad = {
  room_id: string;
  player_id: string;
  loaded: number;
  updated_at: string;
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

const ICON_SEEDS = [
  {
    id: "moon-deer",
    name: "월광의 사슴",
    description: "모든 신규 플레이어에게 지급되는 기본 아이콘입니다.",
    image: "/avatar-basic-deer.png",
    price: 0,
    velvetBonusBps: 0,
    xpBonusBps: 0,
    lossProtectionBps: 0,
  },
  {
    id: "midnight-fox",
    name: "미드나이트 여우",
    description: "승리 보상 벨벳 +10%",
    image: "/icons/icon-midnight-fox.png",
    price: 2_000_000,
    velvetBonusBps: 1_000,
    xpBonusBps: 0,
    lossProtectionBps: 0,
  },
  { id: "archive-owl", name: "서고의 올빼미", description: "XP +10%", image: "/icons/icon-archive-owl.png", price: 4_000_000, velvetBonusBps: 0, xpBonusBps: 1_000, lossProtectionBps: 0 },
  { id: "amethyst-cat", name: "자수정 고양이", description: "XP +20%", image: "/icons/icon-amethyst-cat.png", price: 10_000_000, velvetBonusBps: 0, xpBonusBps: 2_000, lossProtectionBps: 0 },
  { id: "velvet-raven", name: "벨벳 까마귀", description: "XP +30%", image: "/icons/icon-velvet-raven.png", price: 25_000_000, velvetBonusBps: 0, xpBonusBps: 3_000, lossProtectionBps: 0 },
  { id: "eclipse-lion", name: "월식의 사자", description: "XP +50%", image: "/icons/icon-eclipse-lion.png", price: 75_000_000, velvetBonusBps: 0, xpBonusBps: 5_000, lossProtectionBps: 0 },
  { id: "time-count", name: "시간의 백작", description: "XP +100%", image: "/icons/icon-time-count.png", price: 200_000_000, velvetBonusBps: 0, xpBonusBps: 10_000, lossProtectionBps: 0 },
  { id: "rose-rabbit", name: "장미 토끼", description: "승리 보상 벨벳 +20%", image: "/icons/icon-rose-rabbit.png", price: 6_000_000, velvetBonusBps: 2_000, xpBonusBps: 0, lossProtectionBps: 0 },
  { id: "crimson-fox", name: "진홍 여우", description: "승리 보상 벨벳 +30%", image: "/icons/icon-crimson-fox.png", price: 14_000_000, velvetBonusBps: 3_000, xpBonusBps: 0, lossProtectionBps: 0 },
  { id: "ruby-peacock", name: "루비 공작", description: "승리 보상 벨벳 +50%", image: "/icons/icon-ruby-peacock.png", price: 32_000_000, velvetBonusBps: 5_000, xpBonusBps: 0, lossProtectionBps: 0 },
  { id: "gilded-dragon", name: "황금 드래곤", description: "승리 보상 벨벳 +100%", image: "/icons/icon-gilded-dragon.png", price: 85_000_000, velvetBonusBps: 10_000, xpBonusBps: 0, lossProtectionBps: 0 },
  { id: "silver-hedgehog", name: "은빛 고슴도치", description: "패배 손실 XP -10%", image: "/icons/icon-silver-hedgehog.png", price: 1_000_000, velvetBonusBps: 0, xpBonusBps: 0, lossProtectionBps: 1_000 },
  { id: "obsidian-turtle", name: "흑요석 거북", description: "패배 손실 XP -20%", image: "/icons/icon-obsidian-turtle.png", price: 3_000_000, velvetBonusBps: 0, xpBonusBps: 0, lossProtectionBps: 2_000 },
  { id: "citadel-stag", name: "성채의 수사슴", description: "패배 손실 XP -30%", image: "/icons/icon-citadel-stag.png", price: 10_000_000, velvetBonusBps: 0, xpBonusBps: 0, lossProtectionBps: 3_000 },
  { id: "phoenix-shield", name: "불사조 방패", description: "패배 손실 XP -50%", image: "/icons/icon-phoenix-shield.png", price: 30_000_000, velvetBonusBps: 0, xpBonusBps: 0, lossProtectionBps: 5_000 },
  { id: "eternal-guardian", name: "영원의 수호자", description: "패배 손실 XP -100%", image: "/icons/icon-eternal-guardian.png", price: 80_000_000, velvetBonusBps: 0, xpBonusBps: 0, lossProtectionBps: 10_000 },
] as const;

const ROOM_LIMIT = 20;
const HOST_HEARTBEAT_TIMEOUT_MS = 15_000;
const READY_START_TIMEOUT_MS = 20_000;
const MATCH_HEARTBEAT_TIMEOUT_MS = 15_000;
const MATCH_LOAD_TIMEOUT_MS = 30_000;

class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function db() {
  if (!env.DB) throw new ApiError(503, "database_unavailable", "게임 데이터베이스를 사용할 수 없습니다.");
  return env.DB;
}

let schemaReady: Promise<void> | null = null;

async function ensureDatabase() {
  schemaReady ??= (async () => {
    await db().batch([
      db().prepare(
        `CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY NOT NULL,
          nickname TEXT NOT NULL,
          nickname_key TEXT NOT NULL,
          password TEXT NOT NULL,
          velvet INTEGER NOT NULL DEFAULT 0,
          xp INTEGER NOT NULL DEFAULT 0,
          equipped_icon_id TEXT NOT NULL DEFAULT 'moon-deer',
          equipped_frame_tier INTEGER NOT NULL DEFAULT 1,
          highest_frame_tier INTEGER NOT NULL DEFAULT 1,
          music_volume INTEGER NOT NULL DEFAULT 35,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY NOT NULL,
          user_id TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          expires_at TEXT NOT NULL
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS icons (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          description TEXT NOT NULL,
          image TEXT NOT NULL,
          price INTEGER NOT NULL DEFAULT 0,
          velvet_bonus_bps INTEGER NOT NULL DEFAULT 0,
          xp_bonus_bps INTEGER NOT NULL DEFAULT 0,
          loss_protection_bps INTEGER NOT NULL DEFAULT 0,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS user_icons (
          user_id TEXT NOT NULL,
          icon_id TEXT NOT NULL,
          acquired_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, icon_id)
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS user_boosts (
          user_id TEXT PRIMARY KEY NOT NULL,
          boost_id TEXT NOT NULL,
          remaining_games INTEGER NOT NULL DEFAULT 0,
          purchased_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS user_boost_inventory (
          user_id TEXT NOT NULL,
          boost_id TEXT NOT NULL,
          remaining_games INTEGER NOT NULL DEFAULT 0,
          purchased_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, boost_id)
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS matchmaking_queue (
          user_id TEXT PRIMARY KEY NOT NULL,
          mode TEXT NOT NULL,
          queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          heartbeat_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          claim_id TEXT
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS rooms (
          id TEXT PRIMARY KEY NOT NULL,
          code TEXT NOT NULL,
          title TEXT NOT NULL,
          mode TEXT NOT NULL,
          host_user_id TEXT NOT NULL,
          host_nickname TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'waiting',
          max_players INTEGER NOT NULL DEFAULT 4,
          game_id TEXT,
          host_heartbeat_at TEXT,
          ready_deadline_at TEXT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS room_players (
          room_id TEXT NOT NULL,
          player_id TEXT NOT NULL,
          user_id TEXT,
          nickname TEXT NOT NULL,
          icon_id TEXT NOT NULL,
          icon_image TEXT NOT NULL,
          level INTEGER NOT NULL DEFAULT 1,
          frame_tier INTEGER NOT NULL DEFAULT 1,
          is_bot INTEGER NOT NULL DEFAULT 0,
          ready INTEGER NOT NULL DEFAULT 0,
          seat_no INTEGER NOT NULL,
          joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (room_id, player_id)
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS match_load_state (
          room_id TEXT NOT NULL,
          player_id TEXT NOT NULL,
          loaded INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (room_id, player_id)
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS games (
          id TEXT PRIMARY KEY NOT NULL,
          room_id TEXT NOT NULL,
          mode TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'playing',
          version INTEGER NOT NULL DEFAULT 0,
          turn_number INTEGER NOT NULL DEFAULT 1,
          active_player_id TEXT,
          state_json TEXT NOT NULL,
          pot INTEGER NOT NULL DEFAULT 0,
          started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          finished_at TEXT
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS game_actions (
          id TEXT PRIMARY KEY NOT NULL,
          game_id TEXT NOT NULL,
          request_id TEXT NOT NULL,
          player_id TEXT NOT NULL,
          turn_number INTEGER NOT NULL,
          action_type TEXT NOT NULL,
          payload_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ),
      db().prepare(
        `CREATE TABLE IF NOT EXISTS game_results (
          game_id TEXT PRIMARY KEY NOT NULL,
          result_json TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
      ),
    ]);
    for (const statement of [
      "ALTER TABLE icons ADD COLUMN xp_bonus_bps INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE icons ADD COLUMN loss_protection_bps INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE users ADD COLUMN equipped_frame_tier INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN highest_frame_tier INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE users ADD COLUMN music_volume INTEGER NOT NULL DEFAULT 35",
      "ALTER TABLE rooms ADD COLUMN host_heartbeat_at TEXT",
      "ALTER TABLE rooms ADD COLUMN ready_deadline_at TEXT",
      "ALTER TABLE room_players ADD COLUMN frame_tier INTEGER NOT NULL DEFAULT 1",
    ]) {
      try {
        await db().prepare(statement).run();
      } catch (error) {
        if (!(error instanceof Error) || !error.message.toLowerCase().includes("duplicate column")) {
          throw error;
        }
      }
    }
    await db()
      .prepare(
        `UPDATE users
         SET highest_frame_tier = MIN(
           11,
           MAX(
             1,
             highest_frame_tier,
             equipped_frame_tier,
             CAST(((CAST(MAX(0, xp) / 100 AS INTEGER) + 1) / 10) AS INTEGER) + 1
           )
         )`,
      )
      .run();
    await db()
      .prepare(
        `INSERT OR IGNORE INTO user_boost_inventory
         (user_id, boost_id, remaining_games, purchased_at, updated_at)
         SELECT user_id, boost_id, remaining_games, purchased_at, updated_at
         FROM user_boosts`,
      )
      .run();
    await db().batch([
      db().prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS users_nickname_key_unique ON users(nickname_key)",
      ),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)",
      ),
      db().prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS rooms_code_unique ON rooms(code)",
      ),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS rooms_status_updated_idx ON rooms(status, updated_at)",
      ),
      db().prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS room_players_seat_unique ON room_players(room_id, seat_no)",
      ),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS room_players_user_idx ON room_players(user_id)",
      ),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS matchmaking_queue_mode_idx ON matchmaking_queue(mode, queued_at)",
      ),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS matchmaking_queue_heartbeat_idx ON matchmaking_queue(heartbeat_at)",
      ),
      db().prepare("DROP INDEX IF EXISTS games_room_unique"),
      db().prepare("CREATE INDEX IF NOT EXISTS games_room_idx ON games(room_id)"),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS games_status_idx ON games(status)",
      ),
      db().prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS game_actions_request_unique ON game_actions(game_id, request_id)",
      ),
      db().prepare(
        "CREATE INDEX IF NOT EXISTS game_actions_turn_idx ON game_actions(game_id, turn_number)",
      ),
    ]);
  })();
  return schemaReady;
}

function now() {
  return new Date().toISOString();
}

function ok<T>(data: T, status = 200, headers?: HeadersInit) {
  return Response.json(
    { ok: true, data, error: null, serverTime: now() },
    { status, headers },
  );
}

function failure(error: unknown) {
  const apiError =
    error instanceof ApiError
      ? error
      : new ApiError(500, "internal_error", "서버가 요청을 처리하지 못했습니다.");
  if (!(error instanceof ApiError)) console.error(error);
  return Response.json(
    {
      ok: false,
      data: null,
      error: { code: apiError.code, message: apiError.message },
      serverTime: now(),
    },
    { status: apiError.status },
  );
}

async function body(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 16_384) throw new ApiError(413, "body_too_large", "요청 본문이 너무 큽니다.");
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "invalid_json", "올바른 요청 형식이 아닙니다.");
  }
}

function requiredString(
  value: unknown,
  field: string,
  min: number,
  max: number,
) {
  if (typeof value !== "string") throw new ApiError(400, "invalid_input", `${field}을(를) 입력해 주세요.`);
  const normalized = value.normalize("NFKC").trim();
  if (normalized.length < min || normalized.length > max) {
    throw new ApiError(400, "invalid_input", `${field}은(는) ${min}–${max}자여야 합니다.`);
  }
  return normalized;
}

function nicknameKey(nickname: string) {
  return nickname.normalize("NFKC").trim().toLocaleLowerCase("ko-KR");
}

function parseCookie(request: Request, name: string) {
  const cookies = request.headers.get("cookie") ?? "";
  for (const pair of cookies.split(";")) {
    const [key, ...value] = pair.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

function sessionCookie(request: Request, token: string) {
  const secure = new URL(request.url).protocol === "https:";
  return [
    `velvet_session=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

function expiredSessionCookie(request: Request) {
  const secure = new URL(request.url).protocol === "https:";
  return [
    "velvet_session=",
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

async function createSession(request: Request, userId: string) {
  const token = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;
  const createdAt = now();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString();
  await db()
    .prepare(
      "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    )
    .bind(token, userId, createdAt, expiresAt)
    .run();
  return sessionCookie(request, token);
}

async function userFromRequest(request: Request, optional = false) {
  const token = parseCookie(request, "velvet_session");
  if (!token) {
    if (optional) return null;
    throw new ApiError(401, "login_required", "로그인이 필요합니다.");
  }
  const row = await db()
    .prepare(
      `SELECT u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`,
    )
    .bind(token, now())
    .first<DbUser>();
  if (!row) {
    if (optional) return null;
    throw new ApiError(401, "session_expired", "로그인이 만료되었습니다.");
  }
  return row;
}

async function userDto(user: DbUser) {
  const icon = await db()
    .prepare("SELECT * FROM icons WHERE id = ?")
    .bind(user.equipped_icon_id)
    .first<DbIcon>();
  const level = levelForXp(user.xp);
  const highestFrameTier = retainedFrameTier({
    highestFrameTier: user.highest_frame_tier,
    currentLevel: level,
    equippedFrameTier: user.equipped_frame_tier,
  });
  return {
    id: user.id,
    nickname: user.nickname,
    velvet: user.velvet,
    reservedVelvet: await reservedStakeForUser(user.id),
    xp: user.xp,
    level,
    equippedIconId: user.equipped_icon_id,
    equippedIconImage: icon?.image ?? "/avatar-basic-deer.png",
    equippedIconName: icon?.name ?? "월광의 사슴",
    equippedFrameTier: Math.min(highestFrameTier, Math.max(1, user.equipped_frame_tier ?? 1)),
    highestFrameTier,
    musicVolume: Math.min(100, Math.max(0, user.music_volume ?? 35)),
  };
}

let iconsReady: Promise<void> | null = null;

async function ensureSeedIcons() {
  iconsReady ??= db().batch(
    ICON_SEEDS.map((icon) =>
      db()
        .prepare(
          `INSERT INTO icons
           (id, name, description, image, price, velvet_bonus_bps, xp_bonus_bps, loss_protection_bps, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             image = excluded.image,
             price = excluded.price,
             velvet_bonus_bps = excluded.velvet_bonus_bps,
             xp_bonus_bps = excluded.xp_bonus_bps,
             loss_protection_bps = excluded.loss_protection_bps,
             active = 1`,
        )
        .bind(
          icon.id,
          icon.name,
          icon.description,
          icon.image,
          icon.price,
          icon.velvetBonusBps,
          icon.xpBonusBps,
          icon.lossProtectionBps,
          now(),
      ),
    ),
  ).then(() => undefined);
  return iconsReady;
}

async function dissolveRoom(roomId: string) {
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<DbRoom>();
  if (!room || !["waiting", "loading", "starting", "playing"].includes(room.status)) return false;
  const claimed = await db()
    .prepare(
      "UPDATE rooms SET status = 'closing', updated_at = ? WHERE id = ? AND status IN ('waiting', 'loading', 'starting', 'playing')",
    )
    .bind(now(), roomId)
    .run();
  if (affected(claimed) !== 1) return false;

  const statements: D1PreparedStatement[] = [];
  if (room.status === "playing" && room.game_id) {
    const game = await db()
      .prepare("SELECT * FROM games WHERE id = ?")
      .bind(room.game_id)
      .first<DbGame>();
    if (game?.status === "playing") {
      const state = JSON.parse(game.state_json) as GameState;
      const stake = modeStake(room.mode);
      for (const userId of state.players.flatMap((player) => (player.userId ? [player.userId] : []))) {
        if (stake > 0) {
          statements.push(
            db()
              .prepare("UPDATE users SET velvet = velvet + ?, updated_at = ? WHERE id = ?")
              .bind(stake, now(), userId),
          );
        }
      }
      statements.push(
        db()
          .prepare("UPDATE games SET status = 'abandoned', finished_at = ? WHERE id = ?")
          .bind(now(), game.id),
      );
    }
  }
  statements.push(
    db().prepare("DELETE FROM match_load_state WHERE room_id = ?").bind(roomId),
    db().prepare("DELETE FROM room_players WHERE room_id = ?").bind(roomId),
    db().prepare("DELETE FROM rooms WHERE id = ?").bind(roomId),
  );
  await db().batch(statements);
  return true;
}

async function cleanupExpiredRooms() {
  const heartbeatCutoff = new Date(Date.now() - HOST_HEARTBEAT_TIMEOUT_MS).toISOString();
  const expired = await db()
    .prepare(
      `SELECT id
       FROM rooms
       WHERE status IN ('waiting', 'playing')
         AND (
           COALESCE(host_heartbeat_at, updated_at) < ?
           OR (status = 'waiting' AND ready_deadline_at IS NOT NULL AND ready_deadline_at <= ?)
         )
       LIMIT 20`,
    )
    .bind(heartbeatCutoff, now())
    .all<{ id: string }>();
  for (const room of expired.results) await dissolveRoom(room.id);
}

async function touchHostHeartbeat(userId: string) {
  await db()
    .prepare(
      "UPDATE rooms SET host_heartbeat_at = ? WHERE host_user_id = ? AND status IN ('waiting', 'loading', 'starting', 'playing')",
    )
    .bind(now(), userId)
    .run();
}

async function syncReadyDeadline(roomId: string) {
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<DbRoom>();
  if (!room || room.status !== "waiting") return;
  const players = await db()
    .prepare("SELECT * FROM room_players WHERE room_id = ?")
    .bind(roomId)
    .all<DbRoomPlayer>();
  const allReady =
    players.results.length >= 2 &&
    players.results.every(
      (player) => Boolean(player.is_bot) || Boolean(player.ready) || player.user_id === room.host_user_id,
    );
  const readyDeadlineAt = allReady
    ? room.ready_deadline_at ??
      new Date(Date.now() + READY_START_TIMEOUT_MS).toISOString()
    : null;
  await db()
    .prepare("UPDATE rooms SET ready_deadline_at = ?, updated_at = ? WHERE id = ?")
    .bind(readyDeadlineAt, now(), roomId)
    .run();
}

async function listRooms() {
  await cleanupExpiredRooms();
  const result = await db()
    .prepare(
      `SELECT r.*, COUNT(rp.player_id) AS player_count
       FROM rooms r
       LEFT JOIN room_players rp ON rp.room_id = r.id
       WHERE r.status IN ('waiting', 'playing')
       GROUP BY r.id
       ORDER BY r.updated_at DESC
       LIMIT ?`,
    )
    .bind(ROOM_LIMIT)
    .all<DbRoom & { player_count: number }>();
  return result.results.map((room) => ({
    id: room.id,
    code: room.code,
    title: room.title,
    mode: room.mode,
    hostNickname: room.host_nickname,
    playerCount: Number(room.player_count),
    maxPlayers: room.max_players,
    status: room.status,
    createdAt: room.created_at,
  }));
}

async function roomDetail(roomId: string, viewerUserId?: string) {
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<DbRoom>();
  if (!room) throw new ApiError(404, "room_not_found", "방을 찾을 수 없습니다.");
  if (!["waiting", "loading", "starting", "playing"].includes(room.status)) {
    throw new ApiError(410, "room_closed", "방이 해산되었습니다.");
  }
  const playerResult = await db()
    .prepare("SELECT * FROM room_players WHERE room_id = ? ORDER BY seat_no")
    .bind(roomId)
    .all<DbRoomPlayer>();
  const players = playerResult.results;
  if (
    viewerUserId &&
    !players.some((player) => player.user_id === viewerUserId)
  ) {
    throw new ApiError(403, "not_room_player", "이 방의 참가자가 아닙니다.");
  }
  return {
    id: room.id,
    code: room.code,
    title: room.title,
    mode: room.mode,
    hostNickname: room.host_nickname,
    hostUserId: room.host_user_id,
    playerCount: players.length,
    maxPlayers: room.max_players,
    status: room.status,
    gameId: room.game_id,
    readyDeadlineAt: room.ready_deadline_at,
    createdAt: room.created_at,
    players: players.map((player) => ({
      id: player.player_id,
      userId: player.user_id,
      nickname: player.nickname,
      isBot: Boolean(player.is_bot),
      ready: Boolean(player.ready),
      seatNo: player.seat_no,
      level: player.level,
      frameTier: player.frame_tier ?? frameTierForLevel(player.level),
      iconId: player.icon_id,
      iconImage: player.icon_image,
    })),
  };
}

async function currentRoom(userId: string) {
  const row = await db()
    .prepare(
      `SELECT r.id
       FROM rooms r
       JOIN room_players rp ON rp.room_id = r.id
       WHERE rp.user_id = ? AND r.status IN ('waiting', 'loading', 'starting', 'playing')
       ORDER BY r.updated_at DESC
       LIMIT 1`,
    )
    .bind(userId)
    .first<{ id: string }>();
  return row ? roomDetail(row.id, userId) : null;
}

async function resultForGame(gameId: string) {
  const row = await db()
    .prepare("SELECT result_json FROM game_results WHERE game_id = ?")
    .bind(gameId)
    .first<{ result_json: string }>();
  return row ? JSON.parse(row.result_json) : null;
}

async function gameState(gameId: string, viewerUserId: string) {
  const row = await db()
    .prepare("SELECT * FROM games WHERE id = ?")
    .bind(gameId)
    .first<DbGame>();
  if (!row) throw new ApiError(404, "game_not_found", "게임을 찾을 수 없습니다.");
  const room = await db()
    .prepare("SELECT id FROM rooms WHERE id = ? AND status IN ('waiting', 'playing')")
    .bind(row.room_id)
    .first();
  if (!room || row.status === "abandoned") {
    throw new ApiError(410, "room_closed", "방이 해산되었습니다.");
  }
  const state = JSON.parse(row.state_json) as GameState;
  if (!state.players.some((player) => player.userId === viewerUserId)) {
    throw new ApiError(403, "not_game_player", "이 게임의 참가자가 아닙니다.");
  }
  return {
    row,
    state,
    publicState: redactState(
      state,
      viewerUserId,
      row.status === "finished" ? await resultForGame(gameId) : null,
    ),
  };
}

async function storeData(user: DbUser) {
  const iconRows = await db()
    .prepare(
      `SELECT i.*,
              CASE WHEN ui.user_id IS NULL THEN 0 ELSE 1 END AS owned
       FROM icons i
       LEFT JOIN user_icons ui ON ui.icon_id = i.id AND ui.user_id = ?
       WHERE i.active = 1
       ORDER BY i.price`,
    )
    .bind(user.id)
    .all<DbIcon & { owned: number }>();
  const boostRows = await db()
    .prepare("SELECT * FROM user_boost_inventory WHERE user_id = ?")
    .bind(user.id)
    .all<DbBoost>();
  const boostsById = new Map(boostRows.results.map((boost) => [boost.boost_id, boost]));
  const boostActivity: BoostActivity[] = boostRows.results.map((boost) => ({
    boostId: boost.boost_id,
    remainingGames: boost.remaining_games,
  }));
  const level = levelForXp(user.xp);
  return {
    user: await userDto(user),
    icons: iconRows.results.map((icon) => ({
      id: icon.id,
      name: icon.name,
      description: icon.description,
      image: icon.image,
      price: icon.price,
      velvetBonus: icon.velvet_bonus_bps / 10_000,
      xpBonus: icon.xp_bonus_bps / 10_000,
      lossProtection: icon.loss_protection_bps / 10_000,
      owned: Boolean(icon.owned),
      equipped: user.equipped_icon_id === icon.id,
    })),
    boosts: BOOSTS.map((boost) => ({
      ...boost,
      eligible: level <= boost.maxLevel,
      canPurchase:
        level <= boost.maxLevel &&
        !hasActiveBoostKind(boostActivity, boost.kind),
      owned: boostsById.has(boost.id),
      activeGames: boostsById.get(boost.id)?.remaining_games ?? 0,
    })),
  };
}

function modeStake(mode: Mode) {
  void mode;
  return 0;
}

function assertModeLevel(user: DbUser, mode: Mode) {
  const requiredLevel = minimumLevelForMode(mode);
  if (levelForXp(user.xp) < requiredLevel) {
    throw new ApiError(
      409,
      "league_level_required",
      `${modeLabel(mode)} 리그는 Lv. ${requiredLevel} 이상부터 매칭할 수 있습니다.`,
    );
  }
}

async function reservedStakeForUser(userId: string) {
  const queued = await db()
    .prepare("SELECT mode FROM matchmaking_queue WHERE user_id = ?")
    .bind(userId)
    .first<{ mode: Mode }>();
  if (queued) return modeStake(queued.mode);
  const room = await db()
    .prepare(
      `SELECT r.mode
       FROM rooms r
       JOIN room_players rp ON rp.room_id = r.id
       WHERE rp.user_id = ? AND r.status IN ('loading', 'starting')
       LIMIT 1`,
    )
    .bind(userId)
    .first<{ mode: Mode }>();
  return room ? modeStake(room.mode) : 0;
}

function randomRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function affected(result: D1Result<unknown>) {
  return Number(result.meta.changes ?? 0);
}

async function settleGame(state: GameState) {
  if (state.phase !== "finished" || !state.winnerId) return null;
  const existing = await resultForGame(state.id);
  if (existing) return existing;

  const entries: ResultEntry[] = [];
  const updates: D1PreparedStatement[] = [];
  for (const player of state.players) {
    const won = player.id === state.winnerId;
    if (player.isBot || !player.userId) {
      entries.push({
        playerId: player.id,
        nickname: player.nickname,
        place: won ? 1 : player.bankrupt ? state.players.length : 2,
        won,
        bankrupt: player.bankrupt,
        xpBase: 0,
        xpBonus: 0,
        xpProtected: 0,
        xpEarned: 0,
        velvetBase: 0,
        velvetBonus: 0,
        velvetEarned: 0,
        levelBefore: player.level,
        levelAfter: player.level,
      });
      continue;
    }
    const user = await db()
      .prepare("SELECT * FROM users WHERE id = ?")
      .bind(player.userId)
      .first<DbUser>();
    if (!user) continue;
    const icon = await db()
      .prepare("SELECT * FROM icons WHERE id = ?")
      .bind(user.equipped_icon_id)
      .first<DbIcon>();
    const boosts = await db()
      .prepare("SELECT * FROM user_boost_inventory WHERE user_id = ? AND remaining_games > 0")
      .bind(user.id)
      .all<DbBoost>();
    const boostActivity: BoostActivity[] = boosts.results.map((boost) => ({
      boostId: boost.boost_id,
      remainingGames: boost.remaining_games,
    }));
    const xpBoostBonusBps = activeBoostBonusBps(boostActivity, "xp");
    const velvetBoostBonusBps = activeBoostBonusBps(
      boostActivity,
      "velvet",
    );
    const xpReward = xpRewardForResult({
      mode: state.mode,
      won,
      turnCount: state.turnNumber,
      currentXp: user.xp,
      xpBonusBps: (icon?.xp_bonus_bps ?? 0) + xpBoostBonusBps,
      lossProtectionBps: icon?.loss_protection_bps ?? 0,
    });
    const levelBefore = levelForXp(user.xp);
    const levelAfter = levelForXp(xpReward.nextXp);
    const highestFrameTierBefore = retainedFrameTier({
      highestFrameTier: user.highest_frame_tier,
      currentLevel: levelBefore,
      equippedFrameTier: user.equipped_frame_tier,
    });
    const unlockedFrameTier = retainedFrameTier({
      highestFrameTier: highestFrameTierBefore,
      currentLevel: levelAfter,
      equippedFrameTier: user.equipped_frame_tier,
    });
    const velvetReward = velvetRewardForResult(
      state.mode,
      won,
      state.turnNumber,
      icon?.velvet_bonus_bps ?? 0,
      velvetBoostBonusBps,
    );
    entries.push({
      playerId: player.id,
      nickname: player.nickname,
      place: won ? 1 : player.bankrupt ? state.players.length : 2,
      won,
      bankrupt: player.bankrupt,
      xpBase: xpReward.base,
      xpBonus: xpReward.bonus,
      xpProtected: xpReward.protected,
      xpEarned: xpReward.earned,
      velvetBase: velvetReward.base,
      velvetBonus: velvetReward.bonus,
      velvetEarned: velvetReward.earned,
      levelBefore,
      levelAfter,
    });
    updates.push(
      db()
        .prepare(
          `UPDATE users
           SET xp = ?,
               velvet = velvet + ?,
               highest_frame_tier = MAX(highest_frame_tier, ?),
               equipped_frame_tier = CASE
                 WHEN ? > ? THEN ?
                 ELSE equipped_frame_tier
               END,
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(
          xpReward.nextXp,
          velvetReward.earned,
          unlockedFrameTier,
          unlockedFrameTier,
          highestFrameTierBefore,
          unlockedFrameTier,
          now(),
          user.id,
        ),
    );
    for (const boost of boosts.results) {
      updates.push(
        db()
          .prepare(
            `UPDATE user_boost_inventory
             SET remaining_games = MAX(0, remaining_games - 1), updated_at = ?
             WHERE user_id = ? AND boost_id = ?`,
          )
          .bind(now(), user.id, boost.boost_id),
      );
    }
  }

  const result = {
    gameId: state.id,
    mode: state.mode,
    pot: state.pot,
    winnerId: state.winnerId,
    entries,
    finishedAt: now(),
  };
  const inserted = await db()
    .prepare(
      "INSERT OR IGNORE INTO game_results (game_id, result_json, created_at) VALUES (?, ?, ?)",
    )
    .bind(state.id, JSON.stringify(result), result.finishedAt)
    .run();
  if (affected(inserted) === 0) return resultForGame(state.id);
  await db().batch([
    ...updates,
    db()
      .prepare("UPDATE games SET status = 'finished', finished_at = ? WHERE id = ?")
      .bind(result.finishedAt, state.id),
  ]);
  return result;
}

async function persistGameState(
  game: DbGame,
  state: GameState,
  action: {
    requestId: string;
    playerId: string;
    type: string;
    payload: unknown;
  },
) {
  state.version = game.version + 1;
  const updated = await db()
    .prepare(
      `UPDATE games
       SET state_json = ?, version = ?, turn_number = ?, active_player_id = ?, status = ?
       WHERE id = ? AND version = ?`,
    )
    .bind(
      JSON.stringify(state),
      state.version,
      state.turnNumber,
      state.phase === "playing"
        ? state.players[state.activePlayerIndex]?.id ?? null
        : null,
      state.phase,
      game.id,
      game.version,
    )
    .run();
  if (affected(updated) !== 1) {
    throw new ApiError(409, "version_conflict", "다른 행동이 먼저 처리되었습니다. 최신 상태를 불러옵니다.");
  }
  await db()
    .prepare(
      `INSERT OR IGNORE INTO game_actions
       (id, game_id, request_id, player_id, turn_number, action_type, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      `act_${crypto.randomUUID()}`,
      game.id,
      action.requestId,
      action.playerId,
      state.turnNumber,
      action.type,
      JSON.stringify(action.payload ?? {}),
      now(),
    )
    .run();
  if (state.phase === "finished") await settleGame(state);
  return state;
}

async function handleGet(request: Request) {
  await ensureDatabase();
  await ensureSeedIcons();
  const url = new URL(request.url);
  const action = url.searchParams.get("action") ?? "";

  if (action === "check-nickname") {
    const nickname = requiredString(url.searchParams.get("nickname"), "닉네임", 2, 12);
    const existing = await db()
      .prepare("SELECT id FROM users WHERE nickname_key = ?")
      .bind(nicknameKey(nickname))
      .first();
    return ok({ available: !existing });
  }

  if (action === "bootstrap") {
    const user = await userFromRequest(request, true);
    if (!user) {
      return ok({
        user: null,
        currentRoom: null,
        currentGame: null,
        matchmaking: { state: "idle" as const },
      });
    }
    await touchHostHeartbeat(user.id);
    await cleanupExpiredRooms();
    const room = await currentRoom(user.id);
    const currentGame =
      room?.gameId && room.status === "playing"
        ? (await gameState(room.gameId, user.id)).publicState
        : null;
    return ok({
      user: await userDto(user),
      currentRoom: room,
      currentGame,
      matchmaking: await matchmakingStatus(user),
    });
  }

  const user = await userFromRequest(request);
  await touchHostHeartbeat(user.id);
  await cleanupExpiredRooms();
  if (action === "me") return ok({ user: await userDto(user) });
  if (action === "rooms") return ok({ rooms: await listRooms() });
  if (action === "room") {
    const roomId = requiredString(url.searchParams.get("roomId"), "방 ID", 3, 100);
    return ok({ room: await roomDetail(roomId, user.id) });
  }
  if (action === "game-state") {
    const gameId = requiredString(url.searchParams.get("gameId"), "게임 ID", 3, 100);
    const state = await gameState(gameId, user.id);
    return ok({ game: state.publicState });
  }
  if (action === "matchmaking-status") {
    return ok({ matchmaking: await matchmakingStatus(user) });
  }
  if (action === "ranking") {
    const ranking = await db()
      .prepare(
        `SELECT u.nickname, u.xp, i.image AS icon_image
         FROM users u
         LEFT JOIN icons i ON i.id = u.equipped_icon_id
         ORDER BY u.xp DESC, u.created_at ASC, u.nickname_key ASC
         LIMIT 5`,
      )
      .all<{ nickname: string; xp: number; icon_image: string | null }>();
    return ok({
      players: ranking.results.map((player, index) => ({
        rank: index + 1,
        nickname: player.nickname,
        level: levelForXp(player.xp),
        xp: player.xp,
        iconImage: player.icon_image ?? "/avatar-basic-deer.png",
      })),
    });
  }
  if (action === "store") return ok(await storeData(user));
  throw new ApiError(404, "unknown_action", "지원하지 않는 요청입니다.");
}

async function register(request: Request, payload: Record<string, unknown>) {
  const nickname = requiredString(payload.nickname, "닉네임", 2, 12);
  if (!/^[\p{L}\p{N}_]+$/u.test(nickname)) {
    throw new ApiError(400, "invalid_nickname", "닉네임에는 글자, 숫자, 밑줄만 사용할 수 있습니다.");
  }
  const password = requiredString(payload.password, "비밀번호", 4, 32);
  const existing = await db()
    .prepare("SELECT id FROM users WHERE nickname_key = ?")
    .bind(nicknameKey(nickname))
    .first();
  if (existing) throw new ApiError(409, "nickname_taken", "이미 사용 중인 닉네임입니다.");
  const userId = `user_${crypto.randomUUID()}`;
  const createdAt = now();
  // The product explicitly requests a prototype account without password security.
  // This plaintext field must never be used for sensitive or production identity.
  await db().batch([
    db()
      .prepare(
        `INSERT INTO users
         (id, nickname, nickname_key, password, velvet, xp, equipped_icon_id, equipped_frame_tier, highest_frame_tier, music_volume, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 0, 'moon-deer', 1, 1, 35, ?, ?)`,
      )
      .bind(userId, nickname, nicknameKey(nickname), password, createdAt, createdAt),
    db()
      .prepare(
        "INSERT INTO user_icons (user_id, icon_id, acquired_at) VALUES (?, 'moon-deer', ?)",
      )
      .bind(userId, createdAt),
  ]);
  const user = await db().prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<DbUser>();
  if (!user) throw new ApiError(500, "register_failed", "계정을 만들지 못했습니다.");
  const cookie = await createSession(request, user.id);
  return ok({ user: await userDto(user) }, 201, { "Set-Cookie": cookie });
}

async function login(request: Request, payload: Record<string, unknown>) {
  const nickname = requiredString(payload.nickname, "닉네임", 2, 12);
  const password = requiredString(payload.password, "비밀번호", 4, 32);
  const user = await db()
    .prepare("SELECT * FROM users WHERE nickname_key = ? AND password = ?")
    .bind(nicknameKey(nickname), password)
    .first<DbUser>();
  if (!user) throw new ApiError(401, "invalid_login", "닉네임 또는 비밀번호가 맞지 않습니다.");
  const cookie = await createSession(request, user.id);
  return ok({ user: await userDto(user) }, 200, { "Set-Cookie": cookie });
}

async function logout(request: Request) {
  const token = parseCookie(request, "velvet_session");
  if (token) {
    const session = await db()
      .prepare("SELECT user_id FROM sessions WHERE token = ?")
      .bind(token)
      .first<{ user_id: string }>();
    if (session) await cancelMatchForUser(session.user_id);
    await db().prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
  }
  return ok(
    { loggedOut: true },
    200,
    { "Set-Cookie": expiredSessionCookie(request) },
  );
}

async function createRoom(user: DbUser, payload: Record<string, unknown>) {
  const title = requiredString(payload.title, "방 제목", 2, 28);
  const mode = payload.mode as Mode;
  if (!["afternoon", "twilight", "midnight"].includes(mode)) {
    throw new ApiError(400, "invalid_mode", "게임 모드를 선택해 주세요.");
  }
  if (await currentRoom(user.id)) {
    throw new ApiError(409, "already_in_room", "이미 참가 중인 방이 있습니다.");
  }
  assertModeLevel(user, mode);
  const activeRooms = await db()
    .prepare("SELECT COUNT(*) AS count FROM rooms WHERE status IN ('waiting', 'playing')")
    .first<{ count: number }>();
  if (Number(activeRooms?.count ?? 0) >= ROOM_LIMIT) {
    throw new ApiError(
      409,
      "room_limit_reached",
      `동시에 운영할 수 있는 방은 최대 ${ROOM_LIMIT}개입니다. 잠시 후 다시 시도해 주세요.`,
    );
  }
  const icon = await db()
    .prepare("SELECT * FROM icons WHERE id = ?")
    .bind(user.equipped_icon_id)
    .first<DbIcon>();
  const roomId = `room_${crypto.randomUUID()}`;
  let code = randomRoomCode();
  while (await db().prepare("SELECT id FROM rooms WHERE code = ?").bind(code).first()) code = randomRoomCode();
  const createdAt = now();
  await db().batch([
    db()
      .prepare(
        `INSERT INTO rooms
         (id, code, title, mode, host_user_id, host_nickname, status, max_players, host_heartbeat_at, ready_deadline_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'waiting', 4, ?, NULL, ?, ?)`,
      )
      .bind(roomId, code, title, mode, user.id, user.nickname, createdAt, createdAt, createdAt),
    db()
      .prepare(
        `INSERT INTO room_players
         (room_id, player_id, user_id, nickname, icon_id, icon_image, level, frame_tier, is_bot, ready, seat_no, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 0, ?)`,
      )
      .bind(
        roomId,
        `player_${user.id}`,
        user.id,
        user.nickname,
        user.equipped_icon_id,
        icon?.image ?? "/avatar-basic-deer.png",
        levelForXp(user.xp),
        user.equipped_frame_tier ?? 1,
        createdAt,
      ),
  ]);
  return ok({ room: await roomDetail(roomId, user.id) }, 201);
}

async function joinRoom(user: DbUser, payload: Record<string, unknown>) {
  const roomId = requiredString(payload.roomId, "방 ID", 3, 100);
  const existingRoom = await currentRoom(user.id);
  if (existingRoom && existingRoom.id !== roomId) {
    throw new ApiError(409, "already_in_room", "이미 다른 방에 참가 중입니다.");
  }
  const room = await db().prepare("SELECT * FROM rooms WHERE id = ?").bind(roomId).first<DbRoom>();
  if (!room || room.status !== "waiting") throw new ApiError(409, "room_unavailable", "입장할 수 없는 방입니다.");
  assertModeLevel(user, room.mode);
  const players = await db().prepare("SELECT * FROM room_players WHERE room_id = ? ORDER BY seat_no").bind(roomId).all<DbRoomPlayer>();
  if (players.results.some((player) => player.user_id === user.id)) {
    return ok({ room: await roomDetail(roomId, user.id) });
  }
  if (players.results.length >= room.max_players) throw new ApiError(409, "room_full", "방 정원이 가득 찼습니다.");
  const occupied = new Set(players.results.map((player) => player.seat_no));
  const seatNo = [0, 1, 2, 3].find((seat) => !occupied.has(seat));
  if (seatNo === undefined) throw new ApiError(409, "room_full", "빈 좌석이 없습니다.");
  const icon = await db().prepare("SELECT * FROM icons WHERE id = ?").bind(user.equipped_icon_id).first<DbIcon>();
  await db()
    .prepare(
      `INSERT INTO room_players
       (room_id, player_id, user_id, nickname, icon_id, icon_image, level, frame_tier, is_bot, ready, seat_no, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    )
    .bind(
      roomId,
      `player_${user.id}`,
      user.id,
      user.nickname,
      user.equipped_icon_id,
      icon?.image ?? "/avatar-basic-deer.png",
      levelForXp(user.xp),
      user.equipped_frame_tier ?? 1,
      seatNo,
      now(),
    )
    .run();
  await syncReadyDeadline(roomId);
  return ok({ room: await roomDetail(roomId, user.id) });
}

async function leaveRoom(user: DbUser, payload: Record<string, unknown>) {
  const roomId = requiredString(payload.roomId, "방 ID", 3, 100);
  const room = await db().prepare("SELECT * FROM rooms WHERE id = ?").bind(roomId).first<DbRoom>();
  if (!room) return ok({ left: true });
  if (room.status !== "waiting") throw new ApiError(409, "game_in_progress", "게임 중에는 방을 나갈 수 없습니다.");
  if (room.host_user_id === user.id) {
    await dissolveRoom(roomId);
  } else {
    await db().prepare("DELETE FROM room_players WHERE room_id = ? AND user_id = ?").bind(roomId, user.id).run();
    await syncReadyDeadline(roomId);
  }
  return ok({ left: true });
}

async function roomMutation(
  user: DbUser,
  payload: Record<string, unknown>,
  action: "toggle-ready" | "add-bot" | "remove-bot",
) {
  const roomId = requiredString(payload.roomId, "방 ID", 3, 100);
  const room = await db().prepare("SELECT * FROM rooms WHERE id = ?").bind(roomId).first<DbRoom>();
  if (!room || room.status !== "waiting") throw new ApiError(409, "room_unavailable", "대기 중인 방이 아닙니다.");
  await roomDetail(roomId, user.id);
  if (action === "toggle-ready") {
    if (room.host_user_id === user.id) throw new ApiError(400, "host_always_ready", "방장은 항상 준비 상태입니다.");
    await db().prepare("UPDATE room_players SET ready = CASE ready WHEN 1 THEN 0 ELSE 1 END WHERE room_id = ? AND user_id = ?").bind(roomId, user.id).run();
  } else {
    if (room.host_user_id !== user.id) throw new ApiError(403, "host_only", "방장만 봇을 관리할 수 있습니다.");
    if (action === "add-bot") {
      const players = await db().prepare("SELECT * FROM room_players WHERE room_id = ? ORDER BY seat_no").bind(roomId).all<DbRoomPlayer>();
      if (players.results.length >= 4) throw new ApiError(409, "room_full", "방 정원이 가득 찼습니다.");
      const occupied = new Set(players.results.map((player) => player.seat_no));
      const seatNo = [0, 1, 2, 3].find((seat) => !occupied.has(seat));
      const botCount = players.results.filter((player) => player.is_bot).length + 1;
      await db()
        .prepare(
          `INSERT INTO room_players
           (room_id, player_id, user_id, nickname, icon_id, icon_image, level, frame_tier, is_bot, ready, seat_no, joined_at)
           VALUES (?, ?, NULL, ?, 'moon-deer', '/avatar-basic-deer.png', 1, 1, 1, 1, ?, ?)`,
        )
        .bind(roomId, `bot_${crypto.randomUUID()}`, botNickname(room.mode, botCount), seatNo, now())
        .run();
    } else {
      const playerId = requiredString(payload.playerId, "플레이어 ID", 3, 100);
      await db().prepare("DELETE FROM room_players WHERE room_id = ? AND player_id = ? AND is_bot = 1").bind(roomId, playerId).run();
    }
  }
  await syncReadyDeadline(roomId);
  return ok({ room: await roomDetail(roomId, user.id) });
}

async function startGame(user: DbUser, payload: Record<string, unknown>) {
  const roomId = requiredString(payload.roomId, "방 ID", 3, 100);
  const room = await db().prepare("SELECT * FROM rooms WHERE id = ?").bind(roomId).first<DbRoom>();
  if (!room || room.status !== "waiting") throw new ApiError(409, "room_unavailable", "게임을 시작할 수 없는 방입니다.");
  if (room.host_user_id !== user.id) throw new ApiError(403, "host_only", "방장만 게임을 시작할 수 있습니다.");
  const players = await db().prepare("SELECT * FROM room_players WHERE room_id = ? ORDER BY seat_no").bind(roomId).all<DbRoomPlayer>();
  if (players.results.length < 2) throw new ApiError(409, "not_enough_players", "최소 2명이 필요합니다.");
  if (players.results.some((player) => !player.is_bot && !player.ready)) {
    throw new ApiError(409, "players_not_ready", "모든 플레이어가 준비해야 합니다.");
  }
  const gameId = `game_${crypto.randomUUID()}`;
  const pot = 0;
  const state = createInitialState({
    gameId,
    roomId,
    roomCode: room.code,
    roomTitle: room.title,
    mode: room.mode,
    pot,
    players: players.results.map((player) => ({
      id: player.player_id,
      userId: player.user_id,
      nickname: player.nickname,
      iconId: player.icon_id,
      iconImage: player.icon_image,
      level: player.level,
      frameTier: player.frame_tier ?? frameTierForLevel(player.level),
      isBot: Boolean(player.is_bot),
    })),
  });
  const statements: D1PreparedStatement[] = [];
  statements.push(
    db()
      .prepare(
        `INSERT INTO games
         (id, room_id, mode, status, version, turn_number, active_player_id, state_json, pot, started_at)
         VALUES (?, ?, ?, 'playing', 0, 1, ?, ?, ?, ?)`,
      )
      .bind(
        gameId,
        roomId,
        room.mode,
        state.players[state.activePlayerIndex].id,
        JSON.stringify(state),
        pot,
        now(),
      ),
    db()
      .prepare("UPDATE rooms SET status = 'playing', game_id = ?, ready_deadline_at = NULL, updated_at = ? WHERE id = ? AND status = 'waiting'")
      .bind(gameId, now(), roomId),
  );
  await db().batch(statements);
  return ok({ game: redactState(state, user.id, null) }, 201);
}

function modeLabel(mode: Mode) {
  if (mode === "afternoon") return "애프터눈";
  if (mode === "twilight") return "트와일라잇";
  return "미드나이트";
}

async function cleanupMatchmaking() {
  const queueCutoff = new Date(Date.now() - MATCH_HEARTBEAT_TIMEOUT_MS).toISOString();
  await db()
    .prepare("DELETE FROM matchmaking_queue WHERE heartbeat_at < ?")
    .bind(queueCutoff)
    .run();

  const loadingCutoff = new Date(Date.now() - MATCH_LOAD_TIMEOUT_MS).toISOString();
  const expired = await db()
    .prepare(
      `SELECT id
       FROM rooms
       WHERE status IN ('loading', 'starting') AND updated_at < ?
       LIMIT 20`,
    )
    .bind(loadingCutoff)
    .all<{ id: string }>();
  for (const row of expired.results) {
    await dissolveLoadingMatch(row.id);
  }
}

async function dissolveLoadingMatch(roomId: string, excludedUserId?: string) {
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ? AND status IN ('loading', 'starting')")
    .bind(roomId)
    .first<DbRoom>();
  if (!room) return;
  const humans = await db()
    .prepare(
      `SELECT rp.user_id, ml.updated_at
       FROM room_players rp
       LEFT JOIN match_load_state ml
         ON ml.room_id = rp.room_id AND ml.player_id = rp.player_id
       WHERE rp.room_id = ? AND rp.user_id IS NOT NULL`,
    )
    .bind(roomId)
    .all<{ user_id: string; updated_at: string | null }>();
  const activeCutoff = Date.now() - MATCH_HEARTBEAT_TIMEOUT_MS;
  const timestamp = now();
  const requeue = humans.results
    .filter(
      (player) =>
        player.user_id !== excludedUserId &&
        player.updated_at &&
        Date.parse(player.updated_at) >= activeCutoff,
    )
    .map((player) =>
      db()
        .prepare(
          `INSERT INTO matchmaking_queue
           (user_id, mode, queued_at, heartbeat_at, claim_id)
           VALUES (?, ?, ?, ?, NULL)
           ON CONFLICT(user_id) DO UPDATE SET
             mode = excluded.mode,
             queued_at = excluded.queued_at,
             heartbeat_at = excluded.heartbeat_at,
             claim_id = NULL`,
        )
        .bind(player.user_id, room.mode, timestamp, timestamp),
    );
  await db().batch([
    ...requeue,
    db().prepare("DELETE FROM match_load_state WHERE room_id = ?").bind(roomId),
    db().prepare("DELETE FROM room_players WHERE room_id = ?").bind(roomId),
    db().prepare("DELETE FROM rooms WHERE id = ?").bind(roomId),
  ]);
}

async function createMatchRoom(mode: Mode, queuePlayers: DbMatchQueue[]) {
  const activeRooms = await db()
    .prepare(
      "SELECT COUNT(*) AS count FROM rooms WHERE status IN ('loading', 'starting', 'playing')",
    )
    .first<{ count: number }>();
  if (Number(activeRooms?.count ?? 0) >= ROOM_LIMIT) return null;

  const claimId = `claim_${crypto.randomUUID()}`;
  await db().batch(
    queuePlayers.map((player) =>
      db()
        .prepare(
          "UPDATE matchmaking_queue SET claim_id = ? WHERE user_id = ? AND claim_id IS NULL",
        )
        .bind(claimId, player.user_id),
    ),
  );
  const claimed = await db()
    .prepare("SELECT * FROM matchmaking_queue WHERE claim_id = ? ORDER BY queued_at")
    .bind(claimId)
    .all<DbMatchQueue>();
  if (claimed.results.length !== queuePlayers.length) {
    await db()
      .prepare("UPDATE matchmaking_queue SET claim_id = NULL WHERE claim_id = ?")
      .bind(claimId)
      .run();
    return null;
  }

  const participantRows: Array<{
    user: DbUser;
    icon: DbIcon | null;
  }> = [];
  for (const queued of claimed.results) {
    const participant = await db()
      .prepare("SELECT * FROM users WHERE id = ?")
      .bind(queued.user_id)
      .first<DbUser>();
    if (!participant || participant.velvet < modeStake(mode)) continue;
    const icon = await db()
      .prepare("SELECT * FROM icons WHERE id = ?")
      .bind(participant.equipped_icon_id)
      .first<DbIcon>();
    participantRows.push({ user: participant, icon });
  }
  if (participantRows.length !== claimed.results.length) {
    await db()
      .prepare("DELETE FROM matchmaking_queue WHERE claim_id = ?")
      .bind(claimId)
      .run();
    return null;
  }

  const roomId = `room_${crypto.randomUUID()}`;
  let code = randomRoomCode();
  while (await db().prepare("SELECT id FROM rooms WHERE code = ?").bind(code).first()) {
    code = randomRoomCode();
  }
  const createdAt = now();
  const first = participantRows[0].user;
  const statements: D1PreparedStatement[] = [
    db()
      .prepare(
        `INSERT INTO rooms
         (id, code, title, mode, host_user_id, host_nickname, status, max_players, host_heartbeat_at, ready_deadline_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'loading', 4, ?, NULL, ?, ?)`,
      )
      .bind(
        roomId,
        code,
        `${modeLabel(mode)} 리그 매치`,
        mode,
        first.id,
        first.nickname,
        createdAt,
        createdAt,
        createdAt,
      ),
  ];
  participantRows.forEach(({ user: participant, icon }, seatNo) => {
    const playerId = `player_${participant.id}`;
    statements.push(
      db()
        .prepare(
          `INSERT INTO room_players
           (room_id, player_id, user_id, nickname, icon_id, icon_image, level, frame_tier, is_bot, ready, seat_no, joined_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        )
        .bind(
          roomId,
          playerId,
          participant.id,
          participant.nickname,
          participant.equipped_icon_id,
          icon?.image ?? "/avatar-basic-deer.png",
          levelForXp(participant.xp),
          participant.equipped_frame_tier ?? 1,
          seatNo,
          createdAt,
        ),
      db()
        .prepare(
          `INSERT INTO match_load_state
           (room_id, player_id, loaded, updated_at)
           VALUES (?, ?, 0, ?)`,
        )
        .bind(roomId, playerId, createdAt),
    );
  });
  const botCount = botCountForMatch(participantRows.length);
  for (let botIndex = 0; botIndex < botCount; botIndex += 1) {
    const seatNo = participantRows.length + botIndex;
    statements.push(
      db()
        .prepare(
          `INSERT INTO room_players
           (room_id, player_id, user_id, nickname, icon_id, icon_image, level, frame_tier, is_bot, ready, seat_no, joined_at)
           VALUES (?, ?, NULL, ?, 'moon-deer', '/avatar-basic-deer.png', 1, 1, 1, 1, ?, ?)`,
        )
        .bind(
          roomId,
          `bot_${crypto.randomUUID()}`,
          botNickname(mode, botIndex + 1),
          seatNo,
          createdAt,
        ),
    );
  }
  statements.push(
    db().prepare("DELETE FROM matchmaking_queue WHERE claim_id = ?").bind(claimId),
  );
  await db().batch(statements);
  return roomId;
}

async function processMatchmaking(mode: Mode) {
  await cleanupMatchmaking();
  const stake = modeStake(mode);
  await db()
    .prepare(
      `DELETE FROM matchmaking_queue
       WHERE mode = ?
         AND user_id IN (
           SELECT id FROM users WHERE velvet < ? OR xp < ?
         )`,
    )
    .bind(mode, stake, minimumXpForMode(mode))
    .run();
  const queued = await db()
    .prepare(
      `SELECT *
       FROM matchmaking_queue
       WHERE mode = ? AND claim_id IS NULL
       ORDER BY queued_at
       LIMIT 4`,
    )
    .bind(mode)
    .all<DbMatchQueue>();
  if (queued.results.length === 0) return null;
  const oldestWait = Date.now() - Date.parse(queued.results[0].queued_at);
  if (!shouldStartMatch(queued.results.length, oldestWait)) return null;
  const selected = queued.results.slice(0, 4);
  return createMatchRoom(mode, selected);
}

async function createMatchedGame(roomId: string) {
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<DbRoom>();
  if (!room || room.status !== "loading") return null;
  const claimed = await db()
    .prepare(
      "UPDATE rooms SET status = 'starting', updated_at = ? WHERE id = ? AND status = 'loading'",
    )
    .bind(now(), roomId)
    .run();
  if (affected(claimed) !== 1) return null;
  try {
    const players = await db()
      .prepare("SELECT * FROM room_players WHERE room_id = ? ORDER BY seat_no")
      .bind(roomId)
      .all<DbRoomPlayer>();
    const gameId = `game_${crypto.randomUUID()}`;
    const pot = 0;
    const state = createInitialState({
      gameId,
      roomId,
      roomCode: room.code,
      roomTitle: room.title,
      mode: room.mode,
      pot,
      players: players.results.map((player) => ({
        id: player.player_id,
        userId: player.user_id,
        nickname: player.nickname,
        iconId: player.icon_id,
        iconImage: player.icon_image,
        level: player.level,
        frameTier: player.frame_tier ?? frameTierForLevel(player.level),
        isBot: Boolean(player.is_bot),
      })),
    });
    const statements: D1PreparedStatement[] = [];
    statements.push(
      db()
        .prepare(
          `INSERT INTO games
           (id, room_id, mode, status, version, turn_number, active_player_id, state_json, pot, started_at)
           VALUES (?, ?, ?, 'playing', 0, 1, ?, ?, ?, ?)`,
        )
        .bind(
          gameId,
          roomId,
          room.mode,
          state.players[state.activePlayerIndex].id,
          JSON.stringify(state),
          pot,
          now(),
        ),
      db()
        .prepare(
          "UPDATE rooms SET status = 'playing', game_id = ?, updated_at = ? WHERE id = ? AND status = 'starting'",
        )
        .bind(gameId, now(), roomId),
    );
    await db().batch(statements);
    return gameId;
  } catch (error) {
    await db()
      .prepare(
        "UPDATE rooms SET status = 'loading', updated_at = ? WHERE id = ? AND status = 'starting'",
      )
      .bind(now(), roomId)
      .run();
    throw error;
  }
}

async function matchmakingStatus(user: DbUser) {
  await cleanupMatchmaking();
  const timestamp = now();
  const room = await currentRoom(user.id);
  if (room && ["loading", "starting"].includes(room.status)) {
    const myPlayer = room.players.find((player) => player.userId === user.id);
    if (!myPlayer) throw new ApiError(403, "not_room_player", "매치 참가자가 아닙니다.");
    await db()
      .prepare(
        "UPDATE match_load_state SET updated_at = ? WHERE room_id = ? AND player_id = ?",
      )
      .bind(timestamp, room.id, myPlayer.id)
      .run();
    const loads = await db()
      .prepare("SELECT * FROM match_load_state WHERE room_id = ?")
      .bind(room.id)
      .all<DbMatchLoad>();
    return {
      state: "loading" as const,
      mode: room.mode,
      room,
      loadedCount: loads.results.filter((load) => Boolean(load.loaded)).length,
      humanCount: loads.results.length,
      loadedPlayerIds: loads.results
        .filter((load) => Boolean(load.loaded))
        .map((load) => load.player_id),
    };
  }
  if (room?.status === "playing" && room.gameId) {
    const loaded = await gameState(room.gameId, user.id);
    return {
      state: "starting" as const,
      mode: room.mode,
      room,
      game: loaded.publicState,
    };
  }

  const queued = await db()
    .prepare("SELECT * FROM matchmaking_queue WHERE user_id = ?")
    .bind(user.id)
    .first<DbMatchQueue>();
  if (!queued) return { state: "idle" as const };
  await db()
    .prepare(
      "UPDATE matchmaking_queue SET heartbeat_at = ? WHERE user_id = ?",
    )
    .bind(timestamp, user.id)
    .run();
  await processMatchmaking(queued.mode);
  const matchedRoom = await currentRoom(user.id);
  if (matchedRoom) return matchmakingStatus(user);
  const waiting = await db()
    .prepare(
      "SELECT COUNT(*) AS count FROM matchmaking_queue WHERE mode = ? AND claim_id IS NULL",
    )
    .bind(queued.mode)
    .first<{ count: number }>();
  return {
    state: "queued" as const,
    mode: queued.mode,
    queuedAt: queued.queued_at,
    elapsedSeconds: Math.max(
      0,
      Math.floor((Date.now() - Date.parse(queued.queued_at)) / 1_000),
    ),
    waitingCount: Number(waiting?.count ?? 1),
  };
}

async function startMatchmaking(user: DbUser, payload: Record<string, unknown>) {
  const mode = payload.mode as Mode;
  if (!["afternoon", "twilight", "midnight"].includes(mode)) {
    throw new ApiError(400, "invalid_mode", "리그를 선택해 주세요.");
  }
  if (await currentRoom(user.id)) {
    throw new ApiError(409, "already_in_match", "이미 진행 중인 매치가 있습니다.");
  }
  assertModeLevel(user, mode);
  const timestamp = now();
  await db()
    .prepare(
      `INSERT INTO matchmaking_queue
       (user_id, mode, queued_at, heartbeat_at, claim_id)
       VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT(user_id) DO UPDATE SET
         mode = excluded.mode,
         queued_at = excluded.queued_at,
         heartbeat_at = excluded.heartbeat_at,
         claim_id = NULL`,
    )
    .bind(user.id, mode, timestamp, timestamp)
    .run();
  await processMatchmaking(mode);
  return ok({ matchmaking: await matchmakingStatus(user) });
}

async function markMatchLoaded(user: DbUser) {
  const room = await currentRoom(user.id);
  if (!room || !["loading", "starting", "playing"].includes(room.status)) {
    throw new ApiError(409, "match_not_loading", "로딩 중인 매치가 없습니다.");
  }
  if (room.status === "playing") {
    return ok({ matchmaking: await matchmakingStatus(user) });
  }
  const player = room.players.find((candidate) => candidate.userId === user.id);
  if (!player) throw new ApiError(403, "not_room_player", "매치 참가자가 아닙니다.");
  await db()
    .prepare(
      "UPDATE match_load_state SET loaded = 1, updated_at = ? WHERE room_id = ? AND player_id = ?",
    )
    .bind(now(), room.id, player.id)
    .run();
  const remaining = await db()
    .prepare(
      "SELECT COUNT(*) AS count FROM match_load_state WHERE room_id = ? AND loaded = 0",
    )
    .bind(room.id)
    .first<{ count: number }>();
  if (Number(remaining?.count ?? 0) === 0) await createMatchedGame(room.id);
  return ok({ matchmaking: await matchmakingStatus(user) });
}

async function cancelMatchForUser(userId: string) {
  await db()
    .prepare("DELETE FROM matchmaking_queue WHERE user_id = ?")
    .bind(userId)
    .run();
  const room = await currentRoom(userId);
  if (room && ["loading", "starting"].includes(room.status)) {
    await dissolveLoadingMatch(room.id, userId);
  }
}

async function cancelMatchmaking(user: DbUser) {
  await cancelMatchForUser(user.id);
  return ok({ matchmaking: { state: "idle" as const } });
}

async function leaveFinishedMatch(user: DbUser, payload: Record<string, unknown>) {
  const roomId = requiredString(payload.roomId, "매치 ID", 3, 100);
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<DbRoom>();
  if (!room) return ok({ left: true });
  if (!room.game_id || !(await resultForGame(room.game_id))) {
    throw new ApiError(409, "result_not_ready", "게임 결과가 아직 준비되지 않았습니다.");
  }
  await db()
    .prepare("DELETE FROM room_players WHERE room_id = ? AND user_id = ?")
    .bind(roomId, user.id)
    .run();
  const remaining = await db()
    .prepare(
      "SELECT COUNT(*) AS count FROM room_players WHERE room_id = ? AND user_id IS NOT NULL",
    )
    .bind(roomId)
    .first<{ count: number }>();
  if (Number(remaining?.count ?? 0) === 0) {
    await db().batch([
      db().prepare("DELETE FROM match_load_state WHERE room_id = ?").bind(roomId),
      db().prepare("DELETE FROM room_players WHERE room_id = ?").bind(roomId),
      db().prepare("DELETE FROM rooms WHERE id = ?").bind(roomId),
    ]);
  }
  return ok({ left: true });
}

async function gameAction(user: DbUser, payload: Record<string, unknown>) {
  const gameId = requiredString(payload.gameId, "게임 ID", 3, 100);
  const requestId = requiredString(payload.requestId, "요청 ID", 8, 120);
  const expectedVersion = Number(payload.expectedVersion);
  if (!Number.isInteger(expectedVersion)) throw new ApiError(400, "invalid_version", "상태 버전이 필요합니다.");
  const loaded = await gameState(gameId, user.id);
  if (loaded.row.version !== expectedVersion) {
    throw new ApiError(409, "version_conflict", "최신 게임 상태로 갱신해 주세요.");
  }
  const duplicate = await db().prepare("SELECT id FROM game_actions WHERE game_id = ? AND request_id = ?").bind(gameId, requestId).first();
  if (duplicate) return ok({ game: loaded.publicState });
  const player = loaded.state.players.find((candidate) => candidate.userId === user.id);
  if (!player) throw new ApiError(403, "not_game_player", "게임 참가자가 아닙니다.");
  const type = payload.type;
  let action: PlayerAction;
  if (type === "play") {
    action = { type: "play", cardId: requiredString(payload.cardId, "카드 ID", 3, 100) };
  } else if (type === "draw" || type === "end") {
    action = { type };
  } else {
    throw new ApiError(400, "invalid_action", "지원하지 않는 게임 행동입니다.");
  }
  let next: GameState;
  try {
    next = applyPlayerAction(loaded.state, player.id, action);
  } catch (error) {
    throw new ApiError(409, "illegal_action", error instanceof Error ? error.message : "할 수 없는 행동입니다.");
  }
  await persistGameState(loaded.row, next, {
    requestId,
    playerId: player.id,
    type: action.type,
    payload: action,
  });
  const result = next.phase === "finished" ? await resultForGame(gameId) : null;
  return ok({ game: redactState(next, user.id, result) });
}

async function gameReady(user: DbUser, payload: Record<string, unknown>) {
  const gameId = requiredString(payload.gameId, "게임 ID", 3, 100);
  const requestId = requiredString(payload.requestId, "요청 ID", 8, 120);
  const expectedVersion = Number(payload.expectedVersion);
  if (!Number.isInteger(expectedVersion)) {
    throw new ApiError(400, "invalid_version", "상태 버전이 필요합니다.");
  }
  const loaded = await gameState(gameId, user.id);
  if (loaded.state.gameReady !== false) return ok({ game: loaded.publicState });
  if (loaded.row.version !== expectedVersion) {
    throw new ApiError(409, "version_conflict", "게임 시작 상태를 다시 확인합니다.");
  }
  const player = loaded.state.players.find((candidate) => candidate.userId === user.id);
  if (!player) throw new ApiError(403, "not_game_player", "게임 참가자가 아닙니다.");
  const next = readyGameStart(loaded.state);
  await persistGameState(loaded.row, next, {
    requestId,
    playerId: player.id,
    type: "game_ready",
    payload: {},
  });
  return ok({ game: redactState(next, user.id, null) });
}

async function gameTick(user: DbUser, payload: Record<string, unknown>) {
  const gameId = requiredString(payload.gameId, "게임 ID", 3, 100);
  const requestId = requiredString(payload.requestId, "요청 ID", 8, 120);
  const expectedVersion = Number(payload.expectedVersion);
  const loaded = await gameState(gameId, user.id);
  if (loaded.row.version !== expectedVersion) return ok({ game: loaded.publicState });
  if (loaded.state.gameReady === false) return ok({ game: loaded.publicState });
  const active = loaded.state.players[loaded.state.activePlayerIndex];
  if (!active.isBot && Date.parse(loaded.state.turnDeadline) > Date.now()) {
    return ok({ game: loaded.publicState });
  }
  const next = applyAutomaticTurn(loaded.state);
  await persistGameState(loaded.row, next, {
    requestId,
    playerId: active.id,
    type: active.isBot ? "bot_action" : "timeout",
    payload: {},
  });
  const result = next.phase === "finished" ? await resultForGame(gameId) : null;
  return ok({ game: redactState(next, user.id, result) });
}

async function shopMutation(
  user: DbUser,
  payload: Record<string, unknown>,
  action: "buy-icon" | "equip-icon",
) {
  const iconId = requiredString(payload.iconId, "아이콘 ID", 3, 80);
  const icon = await db().prepare("SELECT * FROM icons WHERE id = ? AND active = 1").bind(iconId).first<DbIcon>();
  if (!icon) throw new ApiError(404, "icon_not_found", "아이콘을 찾을 수 없습니다.");
  const owned = await db().prepare("SELECT user_id FROM user_icons WHERE user_id = ? AND icon_id = ?").bind(user.id, iconId).first();
  if (action === "buy-icon") {
    if (owned) throw new ApiError(409, "already_owned", "이미 보유한 아이콘입니다.");
    const reservedStake = await reservedStakeForUser(user.id);
    if (user.velvet - reservedStake < icon.price) {
      throw new ApiError(409, "insufficient_velvet", "사용 가능한 벨벳이 부족합니다.");
    }
    await db().batch([
      db().prepare("UPDATE users SET velvet = velvet - ?, updated_at = ? WHERE id = ? AND velvet - ? >= ?").bind(icon.price, now(), user.id, reservedStake, icon.price),
      db().prepare("INSERT INTO user_icons (user_id, icon_id, acquired_at) VALUES (?, ?, ?)").bind(user.id, icon.id, now()),
    ]);
  } else {
    if (!owned) throw new ApiError(403, "icon_not_owned", "보유한 아이콘만 장착할 수 있습니다.");
    if (await currentRoom(user.id)) {
      throw new ApiError(409, "icon_locked_in_room", "대기실과 게임 중에는 아이콘을 바꿀 수 없습니다.");
    }
    await db().prepare("UPDATE users SET equipped_icon_id = ?, updated_at = ? WHERE id = ?").bind(icon.id, now(), user.id).run();
  }
  const refreshed = await db().prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first<DbUser>();
  if (!refreshed) throw new ApiError(404, "user_not_found", "계정을 찾을 수 없습니다.");
  return ok(await storeData(refreshed));
}

async function equipFrame(user: DbUser, payload: Record<string, unknown>) {
  const frameTier = Number(payload.frameTier);
  const unlockedTier = retainedFrameTier({
    highestFrameTier: user.highest_frame_tier,
    currentLevel: levelForXp(user.xp),
    equippedFrameTier: user.equipped_frame_tier,
  });
  if (!Number.isInteger(frameTier) || frameTier < 1 || frameTier > unlockedTier) {
    throw new ApiError(409, "frame_locked", "아직 획득하지 않은 레벨 테두리입니다.");
  }
  if (await currentRoom(user.id)) {
    throw new ApiError(409, "frame_locked_in_room", "대기실과 게임 중에는 테두리를 바꿀 수 없습니다.");
  }
  await db()
    .prepare("UPDATE users SET equipped_frame_tier = ?, updated_at = ? WHERE id = ?")
    .bind(frameTier, now(), user.id)
    .run();
  const refreshed = await db()
    .prepare("SELECT * FROM users WHERE id = ?")
    .bind(user.id)
    .first<DbUser>();
  if (!refreshed) throw new ApiError(404, "user_not_found", "계정을 찾을 수 없습니다.");
  return ok(await storeData(refreshed));
}

async function updateSettings(user: DbUser, payload: Record<string, unknown>) {
  const musicVolume = Number(payload.musicVolume);
  if (!Number.isInteger(musicVolume) || musicVolume < 0 || musicVolume > 100) {
    throw new ApiError(400, "invalid_volume", "배경음악 볼륨은 0–100 사이여야 합니다.");
  }
  await db()
    .prepare("UPDATE users SET music_volume = ?, updated_at = ? WHERE id = ?")
    .bind(musicVolume, now(), user.id)
    .run();
  const refreshed = await db()
    .prepare("SELECT * FROM users WHERE id = ?")
    .bind(user.id)
    .first<DbUser>();
  if (!refreshed) throw new ApiError(404, "user_not_found", "계정을 찾을 수 없습니다.");
  return ok({ user: await userDto(refreshed) });
}

async function buyBoost(user: DbUser, payload: Record<string, unknown>) {
  const boostId = requiredString(payload.boostId, "부스트 ID", 3, 80);
  const boost = boostForId(boostId);
  if (!boost) throw new ApiError(404, "boost_not_found", "부스트를 찾을 수 없습니다.");
  if (levelForXp(user.xp) > boost.maxLevel) {
    throw new ApiError(
      409,
      "boost_level_exceeded",
      `${boost.maxLevel}레벨 이하에서만 구매할 수 있습니다.`,
    );
  }
  const activeBoostRows = await db()
    .prepare(
      "SELECT * FROM user_boost_inventory WHERE user_id = ? AND remaining_games > 0",
    )
    .bind(user.id)
    .all<DbBoost>();
  const activeBoosts: BoostActivity[] = activeBoostRows.results.map((entry) => ({
    boostId: entry.boost_id,
    remainingGames: entry.remaining_games,
  }));
  if (hasActiveBoostKind(activeBoosts, boost.kind)) {
    throw new ApiError(
      409,
      "boost_kind_already_active",
      "같은 종류의 부스트를 모두 사용한 뒤 다시 구매할 수 있습니다.",
    );
  }
  const reservedStake = await reservedStakeForUser(user.id);
  if (user.velvet - reservedStake < boost.price) {
    throw new ApiError(409, "insufficient_velvet", "사용 가능한 벨벳이 부족합니다.");
  }
  const updatedAt = now();
  await db().batch([
    db()
      .prepare(
        "UPDATE users SET velvet = velvet - ?, updated_at = ? WHERE id = ? AND velvet - ? >= ?",
      )
      .bind(boost.price, updatedAt, user.id, reservedStake, boost.price),
    db()
      .prepare(
        `INSERT INTO user_boost_inventory
         (user_id, boost_id, remaining_games, purchased_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, boost_id) DO UPDATE SET
           remaining_games = user_boost_inventory.remaining_games + excluded.remaining_games,
           updated_at = excluded.updated_at`,
      )
      .bind(user.id, boost.id, boost.games, updatedAt, updatedAt),
  ]);
  const refreshed = await db()
    .prepare("SELECT * FROM users WHERE id = ?")
    .bind(user.id)
    .first<DbUser>();
  if (!refreshed) throw new ApiError(404, "user_not_found", "계정을 찾을 수 없습니다.");
  return ok(await storeData(refreshed));
}

async function returnToRoom(user: DbUser, payload: Record<string, unknown>) {
  const roomId = requiredString(payload.roomId, "방 ID", 3, 100);
  const room = await db()
    .prepare("SELECT * FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<DbRoom>();
  if (!room) throw new ApiError(404, "room_not_found", "방을 찾을 수 없습니다.");
  await roomDetail(roomId, user.id);
  if (room.status === "waiting") {
    return ok({ room: await roomDetail(roomId, user.id) });
  }
  if (room.status !== "playing" || !room.game_id || !(await resultForGame(room.game_id))) {
    throw new ApiError(409, "result_not_ready", "게임 결과 정산이 아직 끝나지 않았습니다.");
  }
  const updatedAt = now();
  await db().batch([
    db()
      .prepare(
        "UPDATE rooms SET status = 'waiting', game_id = NULL, ready_deadline_at = NULL, updated_at = ? WHERE id = ? AND status = 'playing'",
      )
      .bind(updatedAt, roomId),
    db()
      .prepare(
        `UPDATE room_players
         SET ready = CASE
           WHEN is_bot = 1 OR user_id = ? THEN 1
           ELSE 0
         END,
         level = COALESCE(
           (SELECT CAST((MAX(0, users.xp) / 100) AS INTEGER) + 1 FROM users WHERE users.id = room_players.user_id),
           level
         ),
         frame_tier = COALESCE(
           (SELECT users.equipped_frame_tier FROM users WHERE users.id = room_players.user_id),
           frame_tier
         )
         WHERE room_id = ?`,
      )
      .bind(room.host_user_id, roomId),
  ]);
  await syncReadyDeadline(roomId);
  return ok({ room: await roomDetail(roomId, user.id) });
}

async function handlePost(request: Request) {
  await ensureDatabase();
  await ensureSeedIcons();
  const action = new URL(request.url).searchParams.get("action") ?? "";
  const payload = await body(request);
  if (action === "register") return register(request, payload);
  if (action === "login") return login(request, payload);
  if (action === "logout") return logout(request);
  const user = await userFromRequest(request);
  await touchHostHeartbeat(user.id);
  await cleanupExpiredRooms();
  if (action === "create-room") return createRoom(user, payload);
  if (action === "join-room") return joinRoom(user, payload);
  if (action === "leave-room") return leaveRoom(user, payload);
  if (action === "toggle-ready" || action === "add-bot" || action === "remove-bot") {
    return roomMutation(user, payload, action);
  }
  if (action === "start-game") return startGame(user, payload);
  if (action === "start-matchmaking") return startMatchmaking(user, payload);
  if (action === "match-loaded") return markMatchLoaded(user);
  if (action === "cancel-matchmaking") return cancelMatchmaking(user);
  if (action === "leave-finished-match") return leaveFinishedMatch(user, payload);
  if (action === "game-ready") return gameReady(user, payload);
  if (action === "game-action") return gameAction(user, payload);
  if (action === "game-tick") return gameTick(user, payload);
  if (action === "buy-icon" || action === "equip-icon") return shopMutation(user, payload, action);
  if (action === "equip-frame") return equipFrame(user, payload);
  if (action === "update-settings") return updateSettings(user, payload);
  if (action === "buy-boost") return buyBoost(user, payload);
  if (action === "return-to-room") return returnToRoom(user, payload);
  throw new ApiError(404, "unknown_action", "지원하지 않는 요청입니다.");
}

export async function GET(request: Request) {
  try {
    return await handleGet(request);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    return await handlePost(request);
  } catch (error) {
    return failure(error);
  }
}
