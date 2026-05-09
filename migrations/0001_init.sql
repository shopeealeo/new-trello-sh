-- ============================================================================
-- 0001_init.sql
-- New Trello — initial D1 schema (Tahap 4).
-- ----------------------------------------------------------------------------
-- Conventions (see .kiro/steering/database-conventions.md for full rules):
--   * All primary keys are TEXT holding UUID v4. Client generates UUID for
--     entities that support optimistic UI; Worker generates UUID for server-
--     owned rows (activity_logs, realtime_outbox, cron_job_runs, etc).
--   * Timestamps are INTEGER unix millis (Date.now()).
--   * Soft delete: deleted_at IS NOT NULL. Read queries filter deleted_at IS NULL
--     except in restore/admin endpoints.
--   * Archive: archived_at IS NOT NULL. Archive is user-reversible; soft delete
--     is for destructive operations waiting for purge.
--   * Mutable entities that support concurrent edits carry server_revision
--     INTEGER NOT NULL DEFAULT 1 for optimistic concurrency.
--   * Enum columns use TEXT with CHECK constraints.
--   * Foreign keys are declared but cascade is intentionally minimal to avoid
--     silent data loss; ON DELETE rules are chosen per relation.
--   * No triggers, no stored procedures. All logic lives in the Worker.
--   * Partial indexes (WHERE ...) enforce business uniqueness for "active" rows
--     without blocking historical/soft-deleted duplicates.
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ============================================================================
-- SECTION 1. IDENTITY & ACCESS
-- ============================================================================

-- --- master_accounts -------------------------------------------------------
-- Emails that are allowed to create workspaces.
-- master_account is NOT super admin. It grants only one privilege: POST /workspaces.
CREATE TABLE IF NOT EXISTS master_accounts (
  id           TEXT NOT NULL PRIMARY KEY,
  email        TEXT NOT NULL,                  -- stored lowercased
  label        TEXT,
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','suspended','revoked')),
  created_by   TEXT,                           -- users.id, nullable for seed
  created_at   INTEGER NOT NULL,
  revoked_at   INTEGER,
  revoked_by   TEXT,
  notes        TEXT,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_master_accounts_email_active
  ON master_accounts(email)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_master_accounts_status
  ON master_accounts(status);


-- --- platform_admins -------------------------------------------------------
-- Reserved for future platform-wide admin role. NOT used in MVP runtime.
-- Schema is prepared only so future migrations don't need a breaking change.
CREATE TABLE IF NOT EXISTS platform_admins (
  id           TEXT NOT NULL PRIMARY KEY,
  user_id      TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'platform_admin'
                 CHECK (role IN ('platform_admin','platform_readonly')),
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active','suspended','revoked')),
  created_by   TEXT,
  created_at   INTEGER NOT NULL,
  revoked_at   INTEGER,
  revoked_by   TEXT,
  FOREIGN KEY (user_id)   REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_platform_admins_user_active
  ON platform_admins(user_id)
  WHERE status = 'active';


-- --- users -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             TEXT NOT NULL PRIMARY KEY,
  firebase_uid   TEXT NOT NULL,
  email          TEXT NOT NULL,                -- stored lowercased
  display_name   TEXT,
  photo_url      TEXT,
  provider       TEXT NOT NULL DEFAULT 'google'
                   CHECK (provider IN ('google')),
  status         TEXT NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active','suspended','deleted')),
  last_login_at  INTEGER,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_firebase_uid ON users(firebase_uid);
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email        ON users(email);
CREATE INDEX        IF NOT EXISTS idx_users_status       ON users(status);


-- --- workspaces ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS workspaces (
  id              TEXT NOT NULL PRIMARY KEY,
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL,
  description     TEXT,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  archived_at     INTEGER,
  archived_by     TEXT,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (archived_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_workspaces_slug_active
  ON workspaces(slug)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_workspaces_created_by
  ON workspaces(created_by);

CREATE INDEX IF NOT EXISTS idx_workspaces_archived_deleted
  ON workspaces(archived_at, deleted_at);


-- --- workspace_members -----------------------------------------------------
-- Role hierarchy: owner > admin > manager > member > viewer > limited_guest.
-- access_scope:   full_workspace | assigned_boards_only.
-- limited_guest MUST pair with assigned_boards_only (enforced by CHECK).
CREATE TABLE IF NOT EXISTS workspace_members (
  id            TEXT NOT NULL PRIMARY KEY,
  workspace_id  TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  role          TEXT NOT NULL
                  CHECK (role IN ('owner','admin','manager','member','viewer','limited_guest')),
  access_scope  TEXT NOT NULL
                  CHECK (access_scope IN ('full_workspace','assigned_boards_only')),
  status        TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','removed')),
  joined_at     INTEGER NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  CHECK (
    role <> 'limited_guest' OR access_scope = 'assigned_boards_only'
  ),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)      REFERENCES users(id)      ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_workspace_members_active
  ON workspace_members(workspace_id, user_id)
  WHERE status <> 'removed';

CREATE INDEX IF NOT EXISTS idx_workspace_members_user_status
  ON workspace_members(user_id, status);

CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace_role
  ON workspace_members(workspace_id, role);


-- --- workspace_permission_overrides ----------------------------------------
-- Per-user allow/deny at the workspace level.
-- Primary use case: grant `workspace.create_board` to a specific manager
-- without promoting them to admin.
CREATE TABLE IF NOT EXISTS workspace_permission_overrides (
  id             TEXT NOT NULL PRIMARY KEY,
  workspace_id   TEXT NOT NULL,
  user_id        TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  effect         TEXT NOT NULL
                   CHECK (effect IN ('allow','deny')),
  reason         TEXT,
  created_by     TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  revoked_at     INTEGER,
  revoked_by     TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)      REFERENCES users(id)      ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (revoked_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_workspace_overrides_active
  ON workspace_permission_overrides(workspace_id, user_id, permission_key)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_overrides_lookup
  ON workspace_permission_overrides(user_id, workspace_id, permission_key);


-- --- workspace_invitations -------------------------------------------------
CREATE TABLE IF NOT EXISTS workspace_invitations (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  email           TEXT NOT NULL,               -- lowercased
  role            TEXT NOT NULL
                    CHECK (role IN ('admin','manager','member','viewer','limited_guest')),
  access_scope    TEXT NOT NULL
                    CHECK (access_scope IN ('full_workspace','assigned_boards_only')),
  token_hash      TEXT NOT NULL,               -- SHA-256 hex of raw token
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','accepted','revoked','expired')),
  invited_by      TEXT NOT NULL,
  accepted_by     TEXT,
  expires_at      INTEGER NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  accepted_at     INTEGER,
  revoked_at      INTEGER,
  revoked_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  CHECK (
    role <> 'limited_guest' OR access_scope = 'assigned_boards_only'
  ),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (accepted_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (revoked_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_workspace_invitations_token
  ON workspace_invitations(token_hash);

CREATE UNIQUE INDEX IF NOT EXISTS ux_workspace_invitations_pending_email
  ON workspace_invitations(workspace_id, email)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_email_status
  ON workspace_invitations(email, status);

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_expires
  ON workspace_invitations(status, expires_at);


-- --- boards ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS boards (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL,
  description     TEXT,
  visibility      TEXT NOT NULL DEFAULT 'workspace'
                    CHECK (visibility IN ('workspace','private','assigned_only')),
  position        TEXT NOT NULL DEFAULT '1',   -- fractional index (LexoRank-style)
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  archived_at     INTEGER,
  archived_by     TEXT,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE RESTRICT,
  FOREIGN KEY (archived_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_boards_workspace_slug_active
  ON boards(workspace_id, slug)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_boards_workspace_lifecycle
  ON boards(workspace_id, archived_at, deleted_at);

CREATE INDEX IF NOT EXISTS idx_boards_position
  ON boards(workspace_id, position)
  WHERE deleted_at IS NULL;


-- --- board_members ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS board_members (
  id               TEXT NOT NULL PRIMARY KEY,
  board_id         TEXT NOT NULL,
  user_id          TEXT NOT NULL,
  role             TEXT NOT NULL
                     CHECK (role IN ('board_admin','manager','editor','commenter','viewer','external_client')),
  permissions_json TEXT,                       -- JSON object { permission_key: 'allow' | 'deny' }
  status           TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active','suspended','removed')),
  joined_at        INTEGER NOT NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  server_revision  INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_board_members_active
  ON board_members(board_id, user_id)
  WHERE status <> 'removed';

CREATE INDEX IF NOT EXISTS idx_board_members_user_status
  ON board_members(user_id, status);


-- --- board_permission_overrides --------------------------------------------
CREATE TABLE IF NOT EXISTS board_permission_overrides (
  id             TEXT NOT NULL PRIMARY KEY,
  board_id       TEXT NOT NULL,
  user_id        TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  effect         TEXT NOT NULL
                   CHECK (effect IN ('allow','deny')),
  reason         TEXT,
  created_by     TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  revoked_at     INTEGER,
  revoked_by     TEXT,
  FOREIGN KEY (board_id)   REFERENCES boards(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)    REFERENCES users(id)  ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id)  ON DELETE SET NULL,
  FOREIGN KEY (revoked_by) REFERENCES users(id)  ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_board_overrides_active
  ON board_permission_overrides(board_id, user_id, permission_key)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_board_overrides_lookup
  ON board_permission_overrides(user_id, board_id, permission_key);


-- --- board_invitations -----------------------------------------------------
CREATE TABLE IF NOT EXISTS board_invitations (
  id                TEXT NOT NULL PRIMARY KEY,
  workspace_id      TEXT NOT NULL,
  board_id          TEXT NOT NULL,
  email             TEXT NOT NULL,
  role              TEXT NOT NULL
                      CHECK (role IN ('board_admin','manager','editor','commenter','viewer','external_client')),
  permissions_json  TEXT,
  token_hash        TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','accepted','revoked','expired')),
  invited_by        TEXT NOT NULL,
  accepted_by       TEXT,
  expires_at        INTEGER NOT NULL,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  accepted_at       INTEGER,
  revoked_at        INTEGER,
  revoked_by        TEXT,
  server_revision   INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (invited_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (accepted_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (revoked_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_board_invitations_token
  ON board_invitations(token_hash);

CREATE UNIQUE INDEX IF NOT EXISTS ux_board_invitations_pending_email
  ON board_invitations(board_id, email)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_board_invitations_email_status
  ON board_invitations(email, status);

CREATE INDEX IF NOT EXISTS idx_board_invitations_expires
  ON board_invitations(status, expires_at);


-- ============================================================================
-- SECTION 2. KANBAN CORE
-- ============================================================================

-- --- lists -----------------------------------------------------------------
-- `position` uses TEXT (fractional index / LexoRank-style). Rationale:
--   * Supports "insert between" without rebalancing siblings.
--   * TEXT is lexicographically ordered, so "a" < "b", "a5" < "aa", etc.
--   * REAL would work for small boards but suffers float precision loss on
--     many reorders; TEXT is safer long term.
CREATE TABLE IF NOT EXISTS lists (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  board_id        TEXT NOT NULL,
  name            TEXT NOT NULL,
  position        TEXT NOT NULL,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  archived_at     INTEGER,
  archived_by     TEXT,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE RESTRICT,
  FOREIGN KEY (archived_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_lists_board_position
  ON lists(board_id, position)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lists_lifecycle
  ON lists(board_id, archived_at, deleted_at);


-- --- cards -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cards (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  board_id        TEXT NOT NULL,
  list_id         TEXT NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  position        TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','completed','archived','deleted')),
  priority        TEXT
                    CHECK (priority IS NULL OR priority IN ('low','normal','high','urgent')),
  due_at          INTEGER,
  completed_at    INTEGER,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  archived_at     INTEGER,
  archived_by     TEXT,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (list_id)      REFERENCES lists(id)      ON DELETE RESTRICT,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE RESTRICT,
  FOREIGN KEY (archived_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_cards_list_position
  ON cards(list_id, position)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_cards_board_status
  ON cards(board_id, status);

CREATE INDEX IF NOT EXISTS idx_cards_workspace_created
  ON cards(workspace_id, created_at);

CREATE INDEX IF NOT EXISTS idx_cards_workspace_lifecycle
  ON cards(workspace_id, archived_at, deleted_at);

CREATE INDEX IF NOT EXISTS idx_cards_due_status
  ON cards(due_at, status);


-- --- card_assignees --------------------------------------------------------
CREATE TABLE IF NOT EXISTS card_assignees (
  id           TEXT NOT NULL PRIMARY KEY,
  card_id      TEXT NOT NULL,
  user_id      TEXT NOT NULL,
  assigned_by  TEXT,
  assigned_at  INTEGER NOT NULL,
  removed_at   INTEGER,
  removed_by   TEXT,
  FOREIGN KEY (card_id)     REFERENCES cards(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)     REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (removed_by)  REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_card_assignees_active
  ON card_assignees(card_id, user_id)
  WHERE removed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_card_assignees_user
  ON card_assignees(user_id, removed_at);


-- --- labels ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS labels (
  id           TEXT NOT NULL PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  board_id     TEXT NOT NULL,
  name         TEXT NOT NULL,
  color        TEXT NOT NULL DEFAULT '#64748B',
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  deleted_by   TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_labels_board_name_active
  ON labels(board_id, name)
  WHERE deleted_at IS NULL;


-- --- card_labels -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS card_labels (
  id          TEXT NOT NULL PRIMARY KEY,
  card_id     TEXT NOT NULL,
  label_id    TEXT NOT NULL,
  attached_by TEXT,
  attached_at INTEGER NOT NULL,
  removed_at  INTEGER,
  removed_by  TEXT,
  FOREIGN KEY (card_id)     REFERENCES cards(id)  ON DELETE CASCADE,
  FOREIGN KEY (label_id)    REFERENCES labels(id) ON DELETE CASCADE,
  FOREIGN KEY (attached_by) REFERENCES users(id)  ON DELETE SET NULL,
  FOREIGN KEY (removed_by)  REFERENCES users(id)  ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_card_labels_active
  ON card_labels(card_id, label_id)
  WHERE removed_at IS NULL;


-- --- checklists ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS checklists (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  board_id        TEXT NOT NULL,
  card_id         TEXT NOT NULL,
  title           TEXT NOT NULL,
  position        TEXT NOT NULL,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (card_id)      REFERENCES cards(id)      ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_checklists_card
  ON checklists(card_id, position)
  WHERE deleted_at IS NULL;


-- --- checklist_items -------------------------------------------------------
CREATE TABLE IF NOT EXISTS checklist_items (
  id              TEXT NOT NULL PRIMARY KEY,
  checklist_id    TEXT NOT NULL,
  card_id         TEXT NOT NULL,
  text            TEXT NOT NULL,
  position        TEXT NOT NULL,
  is_done         INTEGER NOT NULL DEFAULT 0
                    CHECK (is_done IN (0,1)),
  done_by         TEXT,
  done_at         INTEGER,
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  deleted_by      TEXT,
  server_revision INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (checklist_id) REFERENCES checklists(id) ON DELETE CASCADE,
  FOREIGN KEY (card_id)      REFERENCES cards(id)      ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (done_by)      REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_checklist_items_list
  ON checklist_items(checklist_id, position)
  WHERE deleted_at IS NULL;


-- --- comments --------------------------------------------------------------
-- `visibility_scope` governs which audience can read the comment:
--   internal          = only workspace-level staff (admin/manager/member)
--   board_members     = any board member
--   external_visible  = visible to external_client as well (default for
--                       comments when external_client is invited to comment)
CREATE TABLE IF NOT EXISTS comments (
  id               TEXT NOT NULL PRIMARY KEY,
  workspace_id     TEXT NOT NULL,
  board_id         TEXT NOT NULL,
  card_id          TEXT NOT NULL,
  body             TEXT NOT NULL,
  visibility_scope TEXT NOT NULL DEFAULT 'board_members'
                     CHECK (visibility_scope IN ('internal','board_members','external_visible')),
  created_by       TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER,
  deleted_by       TEXT,
  server_revision  INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (card_id)      REFERENCES cards(id)      ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_card_created
  ON comments(card_id, created_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_comments_board_created
  ON comments(board_id, created_at)
  WHERE deleted_at IS NULL;


-- --- attachments -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS attachments (
  id               TEXT NOT NULL PRIMARY KEY,
  workspace_id     TEXT NOT NULL,
  board_id         TEXT NOT NULL,
  card_id          TEXT NOT NULL,
  provider         TEXT NOT NULL
                     CHECK (provider IN ('imgbb','imagekit')),
  provider_file_id TEXT,
  original_filename TEXT NOT NULL,
  mime_type        TEXT NOT NULL,
  size_bytes       INTEGER NOT NULL,
  url              TEXT NOT NULL,
  thumbnail_url    TEXT,
  visibility_scope TEXT NOT NULL DEFAULT 'board_members'
                     CHECK (visibility_scope IN ('internal','board_members','external_visible')),
  uploaded_by      TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  deleted_at       INTEGER,
  deleted_by       TEXT,
  server_revision  INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (card_id)      REFERENCES cards(id)      ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by)  REFERENCES users(id)      ON DELETE SET NULL,
  FOREIGN KEY (deleted_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_attachments_card
  ON attachments(card_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attachments_board
  ON attachments(board_id)
  WHERE deleted_at IS NULL;


-- ============================================================================
-- SECTION 3. AUDIT, REALTIME, NOTIFICATION
-- ============================================================================

-- --- activity_logs ---------------------------------------------------------
-- retention_month stores the logical month bucket (YYYY-MM) this row belongs
-- to, used by backup+purge lifecycle. backup_status tracks whether this row
-- has been exported to Google Sheets and whether it's eligible for purge.
CREATE TABLE IF NOT EXISTS activity_logs (
  id               TEXT NOT NULL PRIMARY KEY,
  workspace_id     TEXT,
  board_id         TEXT,
  entity_type      TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  actor_id         TEXT,
  action_type      TEXT NOT NULL,
  category         TEXT NOT NULL
                     CHECK (category IN (
                       'comments','deletions','edits','structure_changes',
                       'movement','attachments','permissions','invitations',
                       'backups','purges','system','security'
                     )),
  summary          TEXT,
  before_json      TEXT,
  after_json       TEXT,
  metadata_json    TEXT,
  visibility_scope TEXT NOT NULL DEFAULT 'workspace_members'
                     CHECK (visibility_scope IN (
                       'internal','workspace_members','board_members',
                       'external_visible','system_only'
                     )),
  deep_link_uri    TEXT,
  created_at       INTEGER NOT NULL,
  retention_month  TEXT NOT NULL,              -- 'YYYY-MM'
  backup_status    TEXT NOT NULL DEFAULT 'not_yet'
                     CHECK (backup_status IN ('not_yet','backed_up','purged')),
  purged_at        INTEGER,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE SET NULL,
  FOREIGN KEY (actor_id)     REFERENCES users(id)      ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_workspace_created
  ON activity_logs(workspace_id, created_at);

CREATE INDEX IF NOT EXISTS idx_activity_logs_board_created
  ON activity_logs(board_id, created_at);

CREATE INDEX IF NOT EXISTS idx_activity_logs_entity
  ON activity_logs(entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_created
  ON activity_logs(actor_id, created_at);

CREATE INDEX IF NOT EXISTS idx_activity_logs_retention
  ON activity_logs(retention_month, backup_status);


-- --- realtime_outbox -------------------------------------------------------
CREATE TABLE IF NOT EXISTS realtime_outbox (
  id                 TEXT NOT NULL PRIMARY KEY,
  event_id           TEXT NOT NULL,
  mutation_id        TEXT,
  workspace_id       TEXT,
  board_id           TEXT,
  entity_type        TEXT NOT NULL,
  entity_id          TEXT NOT NULL,
  action             TEXT NOT NULL,
  event_payload_json TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','published','failed','skipped')),
  attempts           INTEGER NOT NULL DEFAULT 0,
  last_error         TEXT,
  published_at       INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  retention_month    TEXT NOT NULL,
  backup_status      TEXT NOT NULL DEFAULT 'not_yet'
                       CHECK (backup_status IN ('not_yet','backed_up','purged')),
  purged_at          INTEGER,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_realtime_outbox_event ON realtime_outbox(event_id);

CREATE INDEX IF NOT EXISTS idx_realtime_outbox_status_created
  ON realtime_outbox(status, created_at);

CREATE INDEX IF NOT EXISTS idx_realtime_outbox_workspace_created
  ON realtime_outbox(workspace_id, created_at);

CREATE INDEX IF NOT EXISTS idx_realtime_outbox_retention
  ON realtime_outbox(retention_month, backup_status);


-- --- notifications ---------------------------------------------------------
-- In-app notification inbox foundation.
CREATE TABLE IF NOT EXISTS notifications (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT,
  board_id        TEXT,
  user_id         TEXT NOT NULL,
  type            TEXT NOT NULL,
  title           TEXT NOT NULL,
  body            TEXT,
  deep_link_uri   TEXT,
  read_at         INTEGER,
  created_at      INTEGER NOT NULL,
  retention_month TEXT NOT NULL,
  backup_status   TEXT NOT NULL DEFAULT 'not_yet'
                    CHECK (backup_status IN ('not_yet','backed_up','purged')),
  purged_at       INTEGER,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE SET NULL,
  FOREIGN KEY (user_id)      REFERENCES users(id)      ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(user_id, read_at, created_at);

CREATE INDEX IF NOT EXISTS idx_notifications_retention
  ON notifications(retention_month, backup_status);


-- --- notification_reads ----------------------------------------------------
-- Keeps per-user read cursor for bulk notifications (e.g. a single system
-- notification fan-out to multiple users).
CREATE TABLE IF NOT EXISTS notification_reads (
  id              TEXT NOT NULL PRIMARY KEY,
  notification_id TEXT NOT NULL,
  user_id         TEXT NOT NULL,
  read_at         INTEGER NOT NULL,
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)         REFERENCES users(id)         ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_notification_reads_unique
  ON notification_reads(notification_id, user_id);


-- --- telegram_notification_configs -----------------------------------------
-- NOTE: bot tokens are NEVER stored in D1. Only chat_id and config flags live
-- here. Tokens live in Worker secrets (TELEGRAM_BOT_TOKEN).
CREATE TABLE IF NOT EXISTS telegram_notification_configs (
  id             TEXT NOT NULL PRIMARY KEY,
  workspace_id   TEXT,                          -- NULL for global config
  config_scope   TEXT NOT NULL
                   CHECK (config_scope IN ('global','workspace')),
  chat_id        TEXT NOT NULL,
  bot_name       TEXT,
  enabled        INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  notify_backup  INTEGER NOT NULL DEFAULT 1 CHECK (notify_backup IN (0,1)),
  notify_purge   INTEGER NOT NULL DEFAULT 1 CHECK (notify_purge IN (0,1)),
  notify_errors  INTEGER NOT NULL DEFAULT 1 CHECK (notify_errors IN (0,1)),
  created_by     TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)   REFERENCES users(id)      ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_telegram_configs_global
  ON telegram_notification_configs(chat_id)
  WHERE config_scope = 'global';

CREATE INDEX IF NOT EXISTS idx_telegram_configs_workspace
  ON telegram_notification_configs(workspace_id);


-- --- telegram_notification_logs --------------------------------------------
CREATE TABLE IF NOT EXISTS telegram_notification_logs (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT,
  related_type    TEXT,                          -- 'backup_run' | 'purge_run' | 'system' | ...
  related_id      TEXT,
  chat_id         TEXT NOT NULL,
  message_type    TEXT NOT NULL,                 -- 'backup.started' | 'backup.success' | ...
  message_text    TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','sent','failed','skipped')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  last_error      TEXT,
  sent_at         INTEGER,
  created_at      INTEGER NOT NULL,
  retention_month TEXT NOT NULL,
  backup_status   TEXT NOT NULL DEFAULT 'not_yet'
                    CHECK (backup_status IN ('not_yet','backed_up','purged')),
  purged_at       INTEGER,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_telegram_logs_related
  ON telegram_notification_logs(related_type, related_id);

CREATE INDEX IF NOT EXISTS idx_telegram_logs_status_created
  ON telegram_notification_logs(status, created_at);

CREATE INDEX IF NOT EXISTS idx_telegram_logs_retention
  ON telegram_notification_logs(retention_month, backup_status);


-- ============================================================================
-- SECTION 4. IDEMPOTENCY & JOB CONTROL
-- ============================================================================

-- --- idempotency_keys ------------------------------------------------------
-- One row per mutation_id. Worker checks this before applying mutation; if
-- already present, returns cached response for safe client retries.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  id            TEXT NOT NULL PRIMARY KEY,
  mutation_id   TEXT NOT NULL,
  actor_id      TEXT,
  scope         TEXT NOT NULL,                  -- 'workspace.create' | 'card.move' | ...
  request_hash  TEXT NOT NULL,                  -- SHA-256 of canonical request body
  response_json TEXT,                           -- cached response to replay on retry
  status        TEXT NOT NULL DEFAULT 'in_flight'
                  CHECK (status IN ('in_flight','succeeded','failed')),
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_idempotency_keys_mutation
  ON idempotency_keys(mutation_id);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires
  ON idempotency_keys(expires_at);


-- --- cron_job_runs ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS cron_job_runs (
  id               TEXT NOT NULL PRIMARY KEY,
  job_type         TEXT NOT NULL
                     CHECK (job_type IN (
                       'monthly_backup','daily_backup_retry','purge_after_backup',
                       'mark_expired_invitations','outbox_retry'
                     )),
  cron_expression  TEXT,
  status           TEXT NOT NULL DEFAULT 'running'
                     CHECK (status IN ('running','success','failed','skipped')),
  started_at       INTEGER NOT NULL,
  finished_at      INTEGER,
  duration_ms      INTEGER,
  error_message    TEXT,
  metadata_json    TEXT
);

CREATE INDEX IF NOT EXISTS idx_cron_job_runs_type_started
  ON cron_job_runs(job_type, started_at);

CREATE INDEX IF NOT EXISTS idx_cron_job_runs_status
  ON cron_job_runs(status, started_at);


-- --- backup_runs -----------------------------------------------------------
-- One logical backup per target_month. Multiple attempts (same day + retry
-- days) roll up into a single backup_runs row; per-attempt details live in
-- backup_run_attempts.
CREATE TABLE IF NOT EXISTS backup_runs (
  id                      TEXT NOT NULL PRIMARY KEY,
  backup_month            TEXT NOT NULL,           -- calendar month of the run itself, 'YYYY-MM'
  target_month            TEXT NOT NULL,           -- month being backed up, 'YYYY-MM'
  status                  TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','running','success','failed_for_day','failed_final','skipped')),
  day_index               INTEGER NOT NULL DEFAULT 1,
  attempts_today          INTEGER NOT NULL DEFAULT 0,
  total_attempts          INTEGER NOT NULL DEFAULT 0,
  max_attempts_per_day    INTEGER NOT NULL DEFAULT 3,
  max_retry_days          INTEGER NOT NULL DEFAULT 5,
  gas_webapp_url_hash     TEXT,                    -- SHA-256 of the configured GAS URL, for audit w/o leaking URL
  google_sheet_id         TEXT,
  google_sheet_url        TEXT,
  rows_exported           INTEGER NOT NULL DEFAULT 0,
  bytes_exported          INTEGER NOT NULL DEFAULT 0,
  backup_started_at       INTEGER,
  backup_completed_at     INTEGER,
  backup_verified         INTEGER NOT NULL DEFAULT 0 CHECK (backup_verified IN (0,1)),
  last_error              TEXT,
  created_at              INTEGER NOT NULL,
  updated_at              INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_backup_runs_target_active
  ON backup_runs(target_month)
  WHERE status NOT IN ('failed_final','skipped');

CREATE INDEX IF NOT EXISTS idx_backup_runs_target_status
  ON backup_runs(target_month, status);

CREATE INDEX IF NOT EXISTS idx_backup_runs_status_created
  ON backup_runs(status, created_at);


-- --- backup_run_attempts ---------------------------------------------------
CREATE TABLE IF NOT EXISTS backup_run_attempts (
  id              TEXT NOT NULL PRIMARY KEY,
  backup_run_id   TEXT NOT NULL,
  attempt_number  INTEGER NOT NULL,
  day_index       INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running','success','failed','skipped')),
  started_at      INTEGER NOT NULL,
  finished_at     INTEGER,
  rows_exported   INTEGER NOT NULL DEFAULT 0,
  error_message   TEXT,
  response_json   TEXT,
  FOREIGN KEY (backup_run_id) REFERENCES backup_runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_backup_run_attempts_run_attempt
  ON backup_run_attempts(backup_run_id, attempt_number);


-- --- backup_items ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS backup_items (
  id             TEXT NOT NULL PRIMARY KEY,
  backup_run_id  TEXT NOT NULL,
  table_name     TEXT NOT NULL,
  target_month   TEXT NOT NULL,
  row_count      INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','exported','failed','skipped')),
  exported_at    INTEGER,
  checksum       TEXT,
  error_message  TEXT,
  FOREIGN KEY (backup_run_id) REFERENCES backup_runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_backup_items_run_table
  ON backup_items(backup_run_id, table_name);


-- --- purge_runs ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS purge_runs (
  id                    TEXT NOT NULL PRIMARY KEY,
  target_month          TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN (
                            'pending','running','success','failed_for_day',
                            'failed_final','blocked_by_backup_failure','skipped'
                          )),
  backup_run_id         TEXT,                    -- the backup_runs row that unlocked this purge
  day_index             INTEGER NOT NULL DEFAULT 1,
  attempts_today        INTEGER NOT NULL DEFAULT 0,
  total_attempts        INTEGER NOT NULL DEFAULT 0,
  max_attempts_per_day  INTEGER NOT NULL DEFAULT 3,
  max_retry_days        INTEGER NOT NULL DEFAULT 5,
  rows_deleted          INTEGER NOT NULL DEFAULT 0,
  purge_started_at      INTEGER,
  purge_completed_at    INTEGER,
  last_error            TEXT,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL,
  FOREIGN KEY (backup_run_id) REFERENCES backup_runs(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_purge_runs_target_active
  ON purge_runs(target_month)
  WHERE status NOT IN ('failed_final','skipped');

CREATE INDEX IF NOT EXISTS idx_purge_runs_target_status
  ON purge_runs(target_month, status);

CREATE INDEX IF NOT EXISTS idx_purge_runs_backup
  ON purge_runs(backup_run_id);


-- --- purge_run_attempts ----------------------------------------------------
CREATE TABLE IF NOT EXISTS purge_run_attempts (
  id              TEXT NOT NULL PRIMARY KEY,
  purge_run_id    TEXT NOT NULL,
  attempt_number  INTEGER NOT NULL,
  day_index       INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running','success','failed','skipped')),
  started_at      INTEGER NOT NULL,
  finished_at     INTEGER,
  rows_deleted    INTEGER NOT NULL DEFAULT 0,
  error_message   TEXT,
  response_json   TEXT,
  FOREIGN KEY (purge_run_id) REFERENCES purge_runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_purge_run_attempts_run_attempt
  ON purge_run_attempts(purge_run_id, attempt_number);


-- ============================================================================
-- SECTION 5. ANALYTICS / SEARCH FOUNDATION
-- ============================================================================

-- --- analytics_snapshots ---------------------------------------------------
-- Pre-aggregated analytics samples (daily/weekly/monthly counts). Raw events
-- remain in activity_logs; this table exists to avoid recomputing heavy
-- aggregates on read.
CREATE TABLE IF NOT EXISTS analytics_snapshots (
  id              TEXT NOT NULL PRIMARY KEY,
  workspace_id    TEXT NOT NULL,
  board_id        TEXT,
  bucket_type     TEXT NOT NULL
                    CHECK (bucket_type IN ('daily','weekly','monthly')),
  bucket_date     TEXT NOT NULL,                 -- 'YYYY-MM-DD' for the bucket start
  metric_key      TEXT NOT NULL,                 -- 'cards.created' | 'comments.created' | ...
  metric_value    INTEGER NOT NULL DEFAULT 0,
  computed_at     INTEGER NOT NULL,
  retention_month TEXT NOT NULL,
  backup_status   TEXT NOT NULL DEFAULT 'not_yet'
                    CHECK (backup_status IN ('not_yet','backed_up','purged')),
  purged_at       INTEGER,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (board_id)     REFERENCES boards(id)     ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_analytics_snapshots_key
  ON analytics_snapshots(workspace_id, COALESCE(board_id, ''), bucket_type, bucket_date, metric_key);

CREATE INDEX IF NOT EXISTS idx_analytics_snapshots_retention
  ON analytics_snapshots(retention_month, backup_status);


-- --- search_index_queue ----------------------------------------------------
-- Mutation entries that need to be picked up by an asynchronous search
-- indexing worker. Search engine itself is out of scope for Tahap 4.
CREATE TABLE IF NOT EXISTS search_index_queue (
  id           TEXT NOT NULL PRIMARY KEY,
  entity_type  TEXT NOT NULL,                   -- 'card' | 'board' | 'comment' | ...
  entity_id    TEXT NOT NULL,
  operation    TEXT NOT NULL
                 CHECK (operation IN ('index','reindex','delete')),
  status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','processing','done','failed','skipped')),
  attempts     INTEGER NOT NULL DEFAULT 0,
  last_error   TEXT,
  enqueued_at  INTEGER NOT NULL,
  processed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_search_queue_status
  ON search_index_queue(status, enqueued_at);

CREATE INDEX IF NOT EXISTS idx_search_queue_entity
  ON search_index_queue(entity_type, entity_id);


-- ============================================================================
-- END OF 0001_init.sql
-- Follow-ups (future migrations):
--   - 0002_* : seed master_accounts (optional, per env).
--   - Any structural change must be a NEW migration; never edit 0001_init.sql
--     after it has been applied to a live D1 database.
-- ============================================================================
