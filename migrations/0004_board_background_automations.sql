-- 0004_board_background_automations.sql
-- Tambah kolom background di boards + tabel board_automations.
-- Dibuat untuk fitur Board Background + Automation Rules.

-- --- Board background -------------------------------------------------------
ALTER TABLE boards ADD COLUMN background_type TEXT DEFAULT NULL
  CHECK (background_type IS NULL OR background_type IN ('color','gradient','image'));

ALTER TABLE boards ADD COLUMN background_value TEXT DEFAULT NULL;

-- --- Board Automations (Butler-style rules) ---------------------------------
CREATE TABLE IF NOT EXISTS board_automations (
  id              TEXT NOT NULL PRIMARY KEY,
  board_id        TEXT NOT NULL,
  workspace_id    TEXT NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  enabled         INTEGER NOT NULL DEFAULT 1,  -- 1=aktif, 0=nonaktif
  trigger_type    TEXT NOT NULL
                    CHECK (trigger_type IN (
                      'card.moved_to_list',
                      'card.created_in_list',
                      'label.added_to_card'
                    )),
  trigger_config  TEXT NOT NULL DEFAULT '{}',  -- JSON: { list_id?, label_id?, user_id? }
  action_type     TEXT NOT NULL
                    CHECK (action_type IN (
                      'move_card_to_list',
                      'move_card_to_board',
                      'add_label',
                      'archive_card'
                    )),
  action_config   TEXT NOT NULL DEFAULT '{}',  -- JSON: { target_list_id?, target_board_id?, label_id? }
  created_by      TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  FOREIGN KEY (board_id)      REFERENCES boards(id)     ON DELETE CASCADE,
  FOREIGN KEY (workspace_id)  REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)    REFERENCES users(id)      ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_board_automations_board_enabled
  ON board_automations(board_id, enabled)
  WHERE enabled = 1;

CREATE INDEX IF NOT EXISTS idx_board_automations_trigger
  ON board_automations(board_id, trigger_type)
  WHERE enabled = 1;
