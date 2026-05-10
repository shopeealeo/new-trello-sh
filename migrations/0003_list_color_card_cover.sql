-- 0003_list_color_card_cover.sql
-- Tambahkan kolom color ke lists dan cover_attachment_id ke cards.
-- Dibuat pada Tahap 3B (outer card scanning & premium feel).

-- --- lists.color ---------------------------------------------------------
-- Nilai: 'green', 'yellow', 'orange', 'red', 'purple', 'blue', 'teal',
-- 'lime', 'pink', 'gray' (sama seperti LABEL_COLORS di frontend), atau NULL.
ALTER TABLE lists ADD COLUMN color TEXT;

-- --- cards.cover_attachment_id -------------------------------------------
-- Reference ke attachments.id yang dipilih jadi cover. NULL = tanpa cover.
ALTER TABLE cards ADD COLUMN cover_attachment_id TEXT;
