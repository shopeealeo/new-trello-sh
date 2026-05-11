// apps/worker/src/automations/automation-executor.ts
//
// Eksekusi action dari automation yang match trigger.
// Dipanggil setelah mutation card berhasil.

import type { D1Database } from '@cloudflare/workers-types';
import type { AutomationRow } from './automation-types.js';
import { moveCard } from '../kanban/card-service.js';
import { archiveCard } from '../kanban/card-service.js';
import { getInitialPosition } from '@new-trello/shared';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { batch, one } from '../db/d1.js';
import { nowMillis } from '../utils/time.js';

export interface AutomationContext {
  db: D1Database;
  cardId: string;
  cardTitle: string;
  cardRevision: number;
  boardId: string;
  workspaceId: string;
  actorId: string; // user yang memicu trigger
  actorName: string | null;
}

/**
 * Jalankan semua automation yang match. Fire-and-forget — error di satu
 * automation tidak menggagalkan mutation utama.
 */
export async function executeAutomations(
  automations: AutomationRow[],
  ctx: AutomationContext,
): Promise<void> {
  for (const auto of automations) {
    try {
      await executeSingleAutomation(auto, ctx);
    } catch (err) {
      // Log error tapi jangan throw — automation failure tidak boleh
      // menggagalkan mutation utama user.
      console.error(
        `[automation] Gagal eksekusi otomasi "${auto.name}" (${auto.id}):`,
        err instanceof Error ? err.message : err,
      );
    }
  }
}

async function executeSingleAutomation(
  auto: AutomationRow,
  ctx: AutomationContext,
): Promise<void> {
  const actionConfig = JSON.parse(auto.action_config) as Record<string, unknown>;

  switch (auto.action_type) {
    case 'move_card_to_list': {
      const targetListId = actionConfig.target_list_id as string;
      if (!targetListId) return;
      // Reload card revision (mungkin sudah berubah dari mutation sebelumnya)
      const card = await one<{ server_revision: number; list_id: string }>(
        ctx.db.prepare('SELECT server_revision, list_id FROM cards WHERE id = ? AND deleted_at IS NULL').bind(ctx.cardId),
      );
      if (!card || card.list_id === targetListId) return;
      await moveCard({
        db: ctx.db,
        cardId: ctx.cardId,
        userId: ctx.actorId,
        actorName: `Otomasi: ${auto.name}`,
        input: {
          target_list_id: targetListId,
          position: getInitialPosition(),
          expected_revision: card.server_revision,
        },
      });
      break;
    }

    case 'move_card_to_board': {
      const targetBoardId = actionConfig.target_board_id as string;
      const targetListId = actionConfig.target_list_id as string;
      if (!targetBoardId || !targetListId) return;
      const card = await one<{ server_revision: number }>(
        ctx.db.prepare('SELECT server_revision FROM cards WHERE id = ? AND deleted_at IS NULL').bind(ctx.cardId),
      );
      if (!card) return;
      await moveCard({
        db: ctx.db,
        cardId: ctx.cardId,
        userId: ctx.actorId,
        actorName: `Otomasi: ${auto.name}`,
        input: {
          target_list_id: targetListId,
          position: getInitialPosition(),
          expected_revision: card.server_revision,
          target_board_id: targetBoardId,
        },
      });
      break;
    }

    case 'add_label': {
      const labelId = actionConfig.label_id as string;
      if (!labelId) return;
      // Check if label already on card
      const existing = await one<{ id: string }>(
        ctx.db.prepare('SELECT id FROM card_labels WHERE card_id = ? AND label_id = ?').bind(ctx.cardId, labelId),
      );
      if (existing) return;
      const now = nowMillis();
      const clId = crypto.randomUUID();
      await batch(ctx.db, [
        ctx.db
          .prepare('INSERT INTO card_labels (id, card_id, label_id, created_at) VALUES (?, ?, ?, ?)')
          .bind(clId, ctx.cardId, labelId, now),
        buildActivityLogInsert(ctx.db, {
          workspace_id: ctx.workspaceId,
          board_id: ctx.boardId,
          entity_type: 'card',
          entity_id: ctx.cardId,
          actor_id: ctx.actorId,
          action_type: 'card.label.added',
          category: 'edits',
          summary: `Otomasi "${auto.name}" menambahkan label ke kartu ${ctx.cardTitle}.`,
          visibility_scope: 'board_members',
          deep_link_uri: `/w/${ctx.workspaceId}/b/${ctx.boardId}?card=${ctx.cardId}`,
        }),
      ]);
      break;
    }

    case 'archive_card': {
      const card = await one<{ server_revision: number }>(
        ctx.db.prepare('SELECT server_revision FROM cards WHERE id = ? AND deleted_at IS NULL AND archived_at IS NULL').bind(ctx.cardId),
      );
      if (!card) return;
      await archiveCard({
        db: ctx.db,
        cardId: ctx.cardId,
        userId: ctx.actorId,
        actorName: `Otomasi: ${auto.name}`,
        expectedRevision: card.server_revision,
      });
      break;
    }
  }
}
