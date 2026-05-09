-- ============================================================================
-- 0002_media_chat_routing.sql
-- New Trello — Tahap 4.1 addendum.
-- ----------------------------------------------------------------------------
-- Adds:
--   * attachments: new columns for multi-provider pipeline
--     (R2 staging + ImgBB canonical + retry metadata + session/list link).
--   * labels: color naming, ordering, activation flag.
--   * 16 new tables for media capture session, provider assets, delivery
--     jobs, Telegram routing, label routing, internal chat rooms, and
--     per-user list collapse preferences.
-- ----------------------------------------------------------------------------
-- Conventions (same as 0001_init.sql):
--   * UUID TEXT primary keys, unix millis timestamps.
--   * Enum columns use TEXT with CHECK (for tables introduced in this file).
--     Columns added via ALTER TABLE ADD COLUMN are plain TEXT; Worker layer
--     enforces enum membership via validators in packages/shared.
--   * Partial unique indexes for "active row" business uniqueness.
--   * No triggers, no stored procedures.
-- ============================================================================

PRAGMA foreign_keys = ON;


-- ============================================================================
-- SECTION 1. EXTEND EXISTING TABLES
-- ============================================================================

-- --- attachments -----------------------------------------------------------
-- Legacy columns `provider` and `url` stay as-is. New canonical_* /
-- source_* columns drive the multi-provider pipeline. Worker fills legacy
-- columns with the canonical value so old readers keep working.
ALTER TABLE attachments ADD COLUMN list_id            TEXT;
ALTER TABLE attachments ADD COLUMN checksum           TEXT;
ALTER TABLE attachments ADD COLUMN canonical_provider TEXT;   -- 'r2' | 'imgbb' | 'imagekit'
ALTER TABLE attachments ADD COLUMN canonical_url      TEXT;
ALTER TABLE attachments ADD COLUMN source_provider    TEXT;   -- where the user originally uploaded
ALTER TABLE attachments ADD COLUMN source_url         TEXT;
ALTER TABLE attachments ADD COLUMN r2_object_key      TEXT;
ALTER TABLE attachments ADD COLUMN r2_status          TEXT DEFAULT 'not_yet';
ALTER TABLE attachments ADD COLUMN imgbb_status       TEXT DEFAULT 'not_yet';
ALTER TABLE attachments ADD COLUMN imagekit_status    TEXT DEFAULT 'not_yet';
ALTER TABLE attachments ADD COLUMN upload_status      TEXT DEFAULT 'pending';
ALTER TABLE attachments ADD COLUMN retry_count        INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attachments ADD COLUMN retry_day_index    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attachments ADD COLUMN next_retry_at      INTEGER;
ALTER TABLE attachments ADD COLUMN last_error         TEXT;

CREATE INDEX IF NOT EXISTS idx_attachments_list
  ON attachments(list_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attachments_upload_status
  ON attachments(upload_status, next_retry_at);

CREATE INDEX IF NOT EXISTS idx_attachments_canonical
  ON attachments(canonical_provider, upload_status);


-- --- labels ----------------------------------------------------------------
-- Adds soft-highlighter style colouring, reorder position, and activation.
ALTER TABLE labels ADD COLUMN color_name      TEXT;            -- 'kuning_stabilo', 'hijau_mint', etc.
ALTER TABLE labels ADD COLUMN color_hex       TEXT;            -- '#FEF08A'
ALTER TABLE labels ADD COLUMN text_color_hex  TEXT;            -- '#0F172A'
ALTER TABLE labels ADD COLUMN position        TEXT;            -- fractional index
ALTER TABLE labels ADD COLUMN is_active       INTEGER NOT NULL DEFAULT 1
                               CHECK (is_active IN (0,1));

CREATE INDEX IF NOT EXISTS idx_labels_board_position
  ON labels(board_id, position)
  WHERE deleted_at IS NULL AND is_active = 1;


-- ============================================================================
-- SECTION 2. MEDIA CAPTURE SESSION
-- ============================================================================

-- --- media_capture_sessions ------------------------------------------------
-- One session per card drawer/editor open. Closes when user minimizes or
-- exits the drawer; expiration cron flips untouched open sessions after
-- MEDIA_SESSION_TIMEOUT minutes.
CREATE TABLE IF NOT EXISTS media_capture_sessions (
  id                   TEXT NOT NULL PRIMARY KEY,
  workspace_id         TEXT NOT NULL,
  board_id             TEXT NOT NULL,
  list_id              TEXT,
  card_id              TEXT NOT NULL,
  user_id              TEXT NOT NULL,
  status               TEXT NOT NULL
                         CHECK (status IN ('open','finalized','expired','cancelled')),
  opened_at            INTEGER NOT NULL,
  finalized_at         INTEGER,
  expired_at           INTEGER,
  final_snapshot_json  TEXT,
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (card_id)      REFERENCES cards(id)      ON DELETE CASCADE,
  FOREIGN KEY (user_id)      REFERENCES users(id)      ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_capture_sessions_card_user_status
  ON media_capture_sessions(card_id, user_id, status);

CREATE INDEX IF NOT EXISTS idx_media_capture_sessions_status_opened
  ON media_capture_sessions(status, opened_at);


-- --- media_capture_items ---------------------------------------------------
-- One row per attachment captured within a session. Items graduate from
-- 'draft' (still inside the open session) to 'queued' (finalized) to
-- 'delivered' (all jobs succeeded) or 'failed'.
CREATE TABLE IF NOT EXISTS media_capture_items (
  id            TEXT NOT NULL PRIMARY KEY,
  session_id    TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  workspace_id  TEXT NOT NULL,
  board_id      TEXT NOT NULL,
  list_id       TEXT,
  card_id       TEXT NOT NULL,
  status        TEXT NOT NULL
                  CHECK (status IN ('draft','queued','delivered','failed','cancelled')),
  created_at    INTEGER NOT NULL,
  finalized_at  INTEGER,
  FOREIGN KEY (session_id)    REFERENCES media_capture_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (attachment_id) REFERENCES attachments(id)            ON DELETE CASCADE,
  FOREIGN KEY (card_id)       REFERENCES cards(id)                  ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_capture_items_session_status
  ON media_capture_items(session_id, status);

CREATE INDEX IF NOT EXISTS idx_media_capture_items_attachment
  ON media_capture_items(attachment_id);


-- ============================================================================
-- SECTION 3. ATTACHMENT PROVIDER ASSETS & DELIVERY JOBS
-- ============================================================================

-- --- attachment_provider_assets --------------------------------------------
-- Fan-out record: one row per attachment × provider. The canonical view is
-- the row with status='success' whose provider matches attachments.canonical_provider.
CREATE TABLE IF NOT EXISTS attachment_provider_assets (
  id               TEXT NOT NULL PRIMARY KEY,
  attachment_id    TEXT NOT NULL,
  provider         TEXT NOT NULL
                     CHECK (provider IN ('r2','imgbb','imagekit','telegram')),
  provider_file_id TEXT,
  url              TEXT,
  thumbnail_url    TEXT,
  bucket           TEXT,                            -- for R2 / ImageKit
  object_key       TEXT,                            -- for R2
  content_type     TEXT,
  size_bytes       INTEGER,
  checksum         TEXT,
  status           TEXT NOT NULL
                     CHECK (status IN (
                       'pending','stored','uploading','success',
                       'failed','failed_final','ready_to_delete','deleted','skipped'
                     )),
  uploaded_at      INTEGER,
  deleted_at       INTEGER,
  error_message    TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  FOREIGN KEY (attachment_id) REFERENCES attachments(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attachment_provider_assets_lookup
  ON attachment_provider_assets(attachment_id, provider, status);

CREATE UNIQUE INDEX IF NOT EXISTS ux_attachment_provider_assets_object_key
  ON attachment_provider_assets(attachment_id, provider, object_key)
  WHERE object_key IS NOT NULL;


-- --- media_delivery_jobs ---------------------------------------------------
-- Drives the async pipeline: store_to_r2, telegram_send_photo, upload_to_imgbb,
-- create_chat_message, delete_r2_after_success, etc. Retry window: 3 attempts
-- per day × 7 days.
CREATE TABLE IF NOT EXISTS media_delivery_jobs (
  id                    TEXT NOT NULL PRIMARY KEY,
  attachment_id         TEXT NOT NULL,
  session_id            TEXT,
  workspace_id          TEXT NOT NULL,
  board_id              TEXT NOT NULL,
  list_id               TEXT,
  card_id               TEXT NOT NULL,
  job_type              TEXT NOT NULL
                          CHECK (job_type IN (
                            'telegram_send_photo','store_to_r2',
                            'upload_to_imgbb','upload_to_imagekit',
                            'delete_r2_after_success',
                            'create_chat_message','update_chat_attachment_url'
                          )),
  target_type           TEXT,      -- 'telegram_user'|'telegram_group'|'telegram_channel'|'chat_room'|NULL
  target_id             TEXT,
  status                TEXT NOT NULL
                          CHECK (status IN (
                            'pending','running','success',
                            'failed_for_day','failed_final','skipped'
                          )),
  attempts_today        INTEGER NOT NULL DEFAULT 0,
  total_attempts        INTEGER NOT NULL DEFAULT 0,
  day_index             INTEGER NOT NULL DEFAULT 1,
  max_attempts_per_day  INTEGER NOT NULL DEFAULT 3,
  max_retry_days        INTEGER NOT NULL DEFAULT 7,
  next_retry_at         INTEGER,
  started_at            INTEGER,
  finished_at           INTEGER,
  last_error            TEXT,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL,
  FOREIGN KEY (attachment_id) REFERENCES attachments(id)              ON DELETE CASCADE,
  FOREIGN KEY (session_id)    REFERENCES media_capture_sessions(id)   ON DELETE SET NULL,
  FOREIGN KEY (card_id)       REFERENCES cards(id)                    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_delivery_jobs_status_retry
  ON media_delivery_jobs(status, next_retry_at);

CREATE INDEX IF NOT EXISTS idx_media_delivery_jobs_attachment_job
  ON media_delivery_jobs(attachment_id, job_type);

CREATE INDEX IF NOT EXISTS idx_media_delivery_jobs_card_status
  ON media_delivery_jobs(card_id, status);


-- ============================================================================
-- SECTION 4. TELEGRAM TARGETS & LABEL ROUTING
-- ============================================================================

-- --- telegram_targets ------------------------------------------------------
-- Stores chat_id for Telegram users/groups/channels. Bot tokens NEVER live
-- here; they stay in Worker Secrets (TELEGRAM_BOT_TOKEN).
CREATE TABLE IF NOT EXISTS telegram_targets (
  id            TEXT NOT NULL PRIMARY KEY,
  workspace_id  TEXT,
  board_id      TEXT,
  target_name   TEXT NOT NULL,
  target_type   TEXT NOT NULL
                  CHECK (target_type IN ('user','group','channel')),
  chat_id       TEXT NOT NULL,
  enabled       INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  created_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER,
  deleted_by    TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_telegram_targets_workspace_board_enabled
  ON telegram_targets(workspace_id, board_id, enabled)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_telegram_targets_chat_id
  ON telegram_targets(chat_id)
  WHERE deleted_at IS NULL;


-- --- label_routes ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS label_routes (
  id            TEXT NOT NULL PRIMARY KEY,
  workspace_id  TEXT NOT NULL,
  board_id      TEXT,                              -- NULL = workspace-wide; board_id = board override
  label_id      TEXT NOT NULL,
  route_name    TEXT NOT NULL,
  enabled       INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  priority      INTEGER NOT NULL DEFAULT 100,
  created_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER,
  deleted_by    TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (label_id)     REFERENCES labels(id)     ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_label_routes_label_enabled
  ON label_routes(label_id, enabled)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_label_routes_workspace_board
  ON label_routes(workspace_id, board_id)
  WHERE deleted_at IS NULL;


-- --- label_route_targets ---------------------------------------------------
CREATE TABLE IF NOT EXISTS label_route_targets (
  id           TEXT NOT NULL PRIMARY KEY,
  route_id     TEXT NOT NULL,
  target_type  TEXT NOT NULL
                 CHECK (target_type IN (
                   'telegram_user','telegram_group','telegram_channel','chat_room'
                 )),
  target_id    TEXT NOT NULL,
  enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  FOREIGN KEY (route_id) REFERENCES label_routes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_label_route_targets_route_enabled
  ON label_route_targets(route_id, target_type, enabled)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_label_route_targets_unique
  ON label_route_targets(route_id, target_type, target_id)
  WHERE deleted_at IS NULL;


-- ============================================================================
-- SECTION 5. INTERNAL CHAT
-- ============================================================================

-- --- chat_profiles ---------------------------------------------------------
-- Display identity used across chat rooms; lives separately from users so
-- users can tweak display_name/avatar without affecting account identity.
CREATE TABLE IF NOT EXISTS chat_profiles (
  id            TEXT NOT NULL PRIMARY KEY,
  user_id       TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  username      TEXT,
  avatar_url    TEXT,
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','deleted')),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_profiles_user
  ON chat_profiles(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_profiles_username
  ON chat_profiles(username)
  WHERE username IS NOT NULL;


-- --- chat_rooms ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_rooms (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  board_id        TEXT,
  name            TEXT NOT NULL,
  slug            TEXT,
  description     TEXT,
  room_type       TEXT NOT NULL
                    CHECK (room_type IN ('workspace','board','label_route','system')),
  visibility      TEXT NOT NULL
                    CHECK (visibility IN ('private','workspace_members','board_members','external_visible')),
  created_by      TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  archived_at     INTEGER,
  archived_by     TEXT,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (archived_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_rooms_workspace_board_lifecycle
  ON chat_rooms(workspace_id, board_id, deleted_at);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_rooms_workspace_slug_active
  ON chat_rooms(workspace_id, slug)
  WHERE slug IS NOT NULL AND deleted_at IS NULL;


-- --- chat_room_members -----------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_room_members (
  id          TEXT NOT NULL PRIMARY KEY,
  room_id     TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  role        TEXT NOT NULL
                CHECK (role IN ('room_owner','room_admin','moderator','member','commenter','viewer')),
  status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','suspended','removed')),
  joined_at   INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)      ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_room_members_active
  ON chat_room_members(room_id, user_id)
  WHERE status <> 'removed';

CREATE INDEX IF NOT EXISTS idx_chat_room_members_user_status
  ON chat_room_members(user_id, status);


-- --- chat_room_permission_overrides ----------------------------------------
CREATE TABLE IF NOT EXISTS chat_room_permission_overrides (
  id             TEXT NOT NULL PRIMARY KEY,
  room_id        TEXT NOT NULL,
  user_id        TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  effect         TEXT NOT NULL CHECK (effect IN ('allow','deny')),
  reason         TEXT,
  created_by     TEXT,
  created_at     INTEGER NOT NULL,
  revoked_at     INTEGER,
  revoked_by     TEXT,
  FOREIGN KEY (room_id)    REFERENCES chat_rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)    REFERENCES users(id)      ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (revoked_by) REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_room_overrides_active
  ON chat_room_permission_overrides(room_id, user_id, permission_key)
  WHERE revoked_at IS NULL;


-- --- chat_messages ---------------------------------------------------------
-- `thread_id` links replies to their parent (a top-level message has
-- thread_id = its own id or NULL — Worker chooses, Tahap 13 will decide).
-- `card_snapshot_json` caches card metadata at send time so preview is
-- stable even after the card title changes.
CREATE TABLE IF NOT EXISTS chat_messages (
  id                  TEXT NOT NULL PRIMARY KEY,
  workspace_id        TEXT NOT NULL,
  board_id            TEXT,
  room_id             TEXT NOT NULL,
  thread_id           TEXT,
  card_id             TEXT,
  list_id             TEXT,
  sender_id           TEXT,
  body                TEXT,
  message_type        TEXT NOT NULL
                        CHECK (message_type IN ('text','image','file','system','card_event')),
  visibility_scope    TEXT NOT NULL DEFAULT 'board_members'
                        CHECK (visibility_scope IN ('internal','workspace_members','board_members','external_visible','system_only')),
  source_type         TEXT NOT NULL
                        CHECK (source_type IN ('manual','card_attachment','telegram_mirror','system_event','label_route')),
  source_id           TEXT,
  card_snapshot_json  TEXT,
  deep_link_uri       TEXT,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  deleted_at          INTEGER,
  deleted_by          TEXT,
  server_revision     INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE SET NULL,
  FOREIGN KEY (room_id)      REFERENCES chat_rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (card_id)      REFERENCES cards(id)      ON DELETE SET NULL,
  FOREIGN KEY (sender_id)    REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_room_created
  ON chat_messages(room_id, created_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_card_created
  ON chat_messages(card_id, created_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread
  ON chat_messages(thread_id, created_at)
  WHERE deleted_at IS NULL;


-- --- chat_message_attachments ----------------------------------------------
-- Live-updatable link between a chat message and an attachment: current_*
-- tracks the current best provider (R2 at first, ImgBB after success).
CREATE TABLE IF NOT EXISTS chat_message_attachments (
  id               TEXT NOT NULL PRIMARY KEY,
  message_id       TEXT NOT NULL,
  attachment_id    TEXT NOT NULL,
  current_provider TEXT NOT NULL
                     CHECK (current_provider IN ('r2','imgbb','imagekit')),
  current_url      TEXT,
  source_url       TEXT,
  thumbnail_url    TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  FOREIGN KEY (message_id)    REFERENCES chat_messages(id) ON DELETE CASCADE,
  FOREIGN KEY (attachment_id) REFERENCES attachments(id)   ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_message_attachments_attachment
  ON chat_message_attachments(attachment_id);


-- --- chat_reactions --------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_reactions (
  id         TEXT NOT NULL PRIMARY KEY,
  message_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (message_id) REFERENCES chat_messages(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)    REFERENCES users(id)         ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_reactions_unique
  ON chat_reactions(message_id, user_id, emoji);


-- --- chat_read_receipts ----------------------------------------------------
-- Tracks last-read message per user per room; one row per (message, user)
-- is kept for audit. Worker may query latest via MAX(read_at).
CREATE TABLE IF NOT EXISTS chat_read_receipts (
  id         TEXT NOT NULL PRIMARY KEY,
  room_id    TEXT NOT NULL,
  message_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  read_at    INTEGER NOT NULL,
  FOREIGN KEY (room_id)    REFERENCES chat_rooms(id)    ON DELETE CASCADE,
  FOREIGN KEY (message_id) REFERENCES chat_messages(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)    REFERENCES users(id)         ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_chat_read_receipts_unique
  ON chat_read_receipts(message_id, user_id);

CREATE INDEX IF NOT EXISTS idx_chat_read_receipts_room_user
  ON chat_read_receipts(room_id, user_id, read_at);


-- ============================================================================
-- SECTION 6. PER-USER LIST PREFERENCES
-- ============================================================================

-- --- user_list_preferences -------------------------------------------------
-- Stores per-user UI flags for lists (currently just collapse state). Scoped
-- per user so one user collapsing a list doesn't affect teammates.
CREATE TABLE IF NOT EXISTS user_list_preferences (
  id            TEXT NOT NULL PRIMARY KEY,
  user_id       TEXT NOT NULL,
  list_id       TEXT NOT NULL,
  is_collapsed  INTEGER NOT NULL DEFAULT 0 CHECK (is_collapsed IN (0,1)),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_user_list_preferences
  ON user_list_preferences(user_id, list_id);


-- ============================================================================
-- END OF 0002_media_chat_routing.sql
-- ============================================================================
