import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    nickname: text("nickname").notNull(),
    nicknameKey: text("nickname_key").notNull(),
    password: text("password").notNull(),
    velvet: integer("velvet").notNull().default(0),
    xp: integer("xp").notNull().default(0),
    equippedIconId: text("equipped_icon_id").notNull().default("moon-deer"),
    equippedFrameTier: integer("equipped_frame_tier").notNull().default(1),
    highestFrameTier: integer("highest_frame_tier").notNull().default(1),
    musicVolume: integer("music_volume").notNull().default(35),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [uniqueIndex("users_nickname_key_unique").on(table.nicknameKey)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    userId: text("user_id").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const icons = sqliteTable("icons", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  image: text("image").notNull(),
  price: integer("price").notNull().default(0),
  velvetBonusBps: integer("velvet_bonus_bps").notNull().default(0),
  xpBonusBps: integer("xp_bonus_bps").notNull().default(0),
  lossProtectionBps: integer("loss_protection_bps").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const userIcons = sqliteTable(
  "user_icons",
  {
    userId: text("user_id").notNull(),
    iconId: text("icon_id").notNull(),
    acquiredAt: text("acquired_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.userId, table.iconId] })],
);

export const userBoosts = sqliteTable("user_boosts", {
  userId: text("user_id").primaryKey(),
  boostId: text("boost_id").notNull(),
  remainingGames: integer("remaining_games").notNull().default(0),
  purchasedAt: text("purchased_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const userBoostInventory = sqliteTable(
  "user_boost_inventory",
  {
    userId: text("user_id").notNull(),
    boostId: text("boost_id").notNull(),
    remainingGames: integer("remaining_games").notNull().default(0),
    purchasedAt: text("purchased_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.userId, table.boostId] })],
);

export const matchmakingQueue = sqliteTable(
  "matchmaking_queue",
  {
    userId: text("user_id").primaryKey(),
    mode: text("mode").notNull(),
    queuedAt: text("queued_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    heartbeatAt: text("heartbeat_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    claimId: text("claim_id"),
  },
  (table) => [
    index("matchmaking_queue_mode_idx").on(table.mode, table.queuedAt),
    index("matchmaking_queue_heartbeat_idx").on(table.heartbeatAt),
  ],
);

export const rooms = sqliteTable(
  "rooms",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    mode: text("mode").notNull(),
    hostUserId: text("host_user_id").notNull(),
    hostNickname: text("host_nickname").notNull(),
    status: text("status").notNull().default("waiting"),
    maxPlayers: integer("max_players").notNull().default(4),
    gameId: text("game_id"),
    hostHeartbeatAt: text("host_heartbeat_at"),
    readyDeadlineAt: text("ready_deadline_at"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("rooms_code_unique").on(table.code),
    index("rooms_status_updated_idx").on(table.status, table.updatedAt),
  ],
);

export const roomPlayers = sqliteTable(
  "room_players",
  {
    roomId: text("room_id").notNull(),
    playerId: text("player_id").notNull(),
    userId: text("user_id"),
    nickname: text("nickname").notNull(),
    iconId: text("icon_id").notNull(),
    iconImage: text("icon_image").notNull(),
    level: integer("level").notNull().default(1),
    frameTier: integer("frame_tier").notNull().default(1),
    isBot: integer("is_bot", { mode: "boolean" }).notNull().default(false),
    ready: integer("ready", { mode: "boolean" }).notNull().default(false),
    seatNo: integer("seat_no").notNull(),
    joinedAt: text("joined_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    primaryKey({ columns: [table.roomId, table.playerId] }),
    uniqueIndex("room_players_seat_unique").on(table.roomId, table.seatNo),
    index("room_players_user_idx").on(table.userId),
  ],
);

export const matchLoadState = sqliteTable(
  "match_load_state",
  {
    roomId: text("room_id").notNull(),
    playerId: text("player_id").notNull(),
    loaded: integer("loaded", { mode: "boolean" }).notNull().default(false),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.roomId, table.playerId] })],
);

export const games = sqliteTable(
  "games",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id").notNull(),
    mode: text("mode").notNull(),
    status: text("status").notNull().default("playing"),
    version: integer("version").notNull().default(0),
    turnNumber: integer("turn_number").notNull().default(1),
    activePlayerId: text("active_player_id"),
    stateJson: text("state_json").notNull(),
    pot: integer("pot").notNull().default(0),
    startedAt: text("started_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    finishedAt: text("finished_at"),
  },
  (table) => [
    index("games_room_idx").on(table.roomId),
    index("games_status_idx").on(table.status),
  ],
);

export const gameActions = sqliteTable(
  "game_actions",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id").notNull(),
    requestId: text("request_id").notNull(),
    playerId: text("player_id").notNull(),
    turnNumber: integer("turn_number").notNull(),
    actionType: text("action_type").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("game_actions_request_unique").on(table.gameId, table.requestId),
    index("game_actions_turn_idx").on(table.gameId, table.turnNumber),
  ],
);

export const gameResults = sqliteTable("game_results", {
  gameId: text("game_id").primaryKey(),
  resultJson: text("result_json").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});
