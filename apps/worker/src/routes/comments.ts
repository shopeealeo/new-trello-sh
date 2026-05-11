// apps/worker/src/routes/comments.ts

import { Hono } from 'hono';
import {
  validateCreateCommentInput,
  validateDeleteCommentInput,
  validateUpdateCommentInput,
} from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { hasPermission } from '../permissions/permission-service.js';
import { success } from '../http/response.js';
import { parseRequestJson } from '../utils/json.js';
import { one } from '../db/d1.js';
import { Errors } from '../http/errors.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../comments/comment-idempotency.js';
import { findMatchingAutomations } from '../automations/automation-service.js';
import { executeAutomations } from '../automations/automation-executor.js';
import {
  createComment,
  listCardComments,
  softDeleteComment,
  updateComment,
  type CommentRowView,
} from '../comments/comment-service.js';

// ---------------------------------------------------------------------------
// Card-scoped routes (/cards/:cardId/comments)
// ---------------------------------------------------------------------------

export const cardCommentsRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
cardCommentsRoutes.use('*', requireFirebaseAuth());

cardCommentsRoutes.get(
  '/:cardId/comments',
  requirePermission('card.view', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const cardId = c.req.param('cardId');
    const card = await one<{ board_id: string; workspace_id: string }>(
      c.env.DB
        .prepare(
          `SELECT board_id, workspace_id FROM cards WHERE id = ? AND deleted_at IS NULL`,
        )
        .bind(cardId),
    );
    if (!card) {
      throw Errors.forbidden('Kartu tidak ditemukan atau Anda tidak memiliki akses.');
    }

    const [moderateDecision, boardMember, workspaceMember] = await Promise.all([
      hasPermission({
        db: c.env.DB,
        subject,
        permission: 'comment.moderate',
        context: { card_id: cardId },
      }),
      one<{ role: string }>(
        c.env.DB
          .prepare(
            `SELECT role FROM board_members
               WHERE board_id = ? AND user_id = ? AND status = 'active'`,
          )
          .bind(card.board_id, subject.user_id),
      ),
      one<{ role: string }>(
        c.env.DB
          .prepare(
            `SELECT role FROM workspace_members
               WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
          )
          .bind(card.workspace_id, subject.user_id),
      ),
    ]);

    const canModerate = moderateDecision.allowed === true;
    const isExternalClient = boardMember?.role === 'external_client';
    const isLimitedGuest = workspaceMember?.role === 'limited_guest';
    const canSeeInternal =
      canModerate ||
      (!isExternalClient &&
        (workspaceMember?.role === 'owner' ||
          workspaceMember?.role === 'admin' ||
          workspaceMember?.role === 'manager' ||
          boardMember?.role === 'board_admin' ||
          boardMember?.role === 'manager'));

    const canSeeExternalVisibleOnly = isExternalClient || isLimitedGuest;

    const comments = await listCardComments({
      db: c.env.DB,
      cardId,
      canSeeInternal,
      canSeeExternalVisibleOnly,
    });

    return success(c, {
      comments,
      can_moderate: canModerate,
      can_comment: (
        await hasPermission({
          db: c.env.DB,
          subject,
          permission: 'comment.create',
          context: { card_id: cardId },
        })
      ).allowed === true,
    });
  },
);

cardCommentsRoutes.post(
  '/:cardId/comments',
  requirePermission('comment.create', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateCommentInput(await parseRequestJson(c));
    const cardId = c.req.param('cardId');

    const requestHash = await hashRequestPayload({
      cardId, id: input.id, body: input.body,
      visibility_scope: input.visibility_scope,
    });
    const guard = await beginIdempotentMutation<{ comment: CommentRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'comment.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const comment = await createComment({
      db: c.env.DB,
      cardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        id: input.id,
        body: input.body,
        visibility_scope: input.visibility_scope,
      },
    });
    const response = { comment, message: 'Komentar berhasil dikirim.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);

    // Fire comment automation triggers
    c.executionCtx.waitUntil((async () => {
      try {
        // Get card info for automation context
        const cardInfo = await one<{ id: string; board_id: string; workspace_id: string; title: string; server_revision: number }>(
          c.env.DB.prepare('SELECT id, board_id, workspace_id, title, server_revision FROM cards WHERE id = ? AND deleted_at IS NULL').bind(cardId),
        );
        if (!cardInfo) return;
        const matches = await findMatchingAutomations(c.env.DB, cardInfo.board_id, 'comment.created', {
          actor_id: subject.user_id,
          comment_body: input.body,
        });
        if (matches.length > 0) {
          await executeAutomations(matches, {
            db: c.env.DB,
            cardId: cardInfo.id,
            cardTitle: cardInfo.title,
            cardRevision: cardInfo.server_revision,
            boardId: cardInfo.board_id,
            workspaceId: cardInfo.workspace_id,
            actorId: subject.user_id,
            actorName: firebaseUser?.displayName ?? null,
          });
        }
      } catch (e) { console.error('[automation] comment trigger error:', e); }
    })());

    return success(c, response, 201);
  },
);

// ---------------------------------------------------------------------------
// Global /comments/:commentId
// ---------------------------------------------------------------------------

export const commentRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
commentRoutes.use('*', requireFirebaseAuth());

async function requireCommentAccess(
  c: import('hono').Context<{ Bindings: Env; Variables: PermissionVariables }>,
  commentId: string,
): Promise<{ card_id: string; created_by: string; canModerate: boolean }> {
  const row = await one<{ card_id: string; created_by: string }>(
    c.env.DB
      .prepare(
        `SELECT card_id, created_by FROM comments WHERE id = ?`,
      )
      .bind(commentId),
  );
  if (!row) {
    throw Errors.forbidden('Komentar tidak ditemukan atau Anda tidak memiliki akses.');
  }
  const subject = await loadPermissionSubject(c);
  // Izin baca kartu yang mengandung komentar.
  const viewDecision = await hasPermission({
    db: c.env.DB,
    subject,
    permission: 'card.view',
    context: { card_id: row.card_id },
  });
  if (!viewDecision.allowed) {
    throw Errors.forbidden('Anda tidak memiliki akses ke kartu ini.');
  }
  const moderateDecision = await hasPermission({
    db: c.env.DB,
    subject,
    permission: 'comment.moderate',
    context: { card_id: row.card_id },
  });
  return {
    card_id: row.card_id,
    created_by: row.created_by,
    canModerate: moderateDecision.allowed === true,
  };
}

commentRoutes.patch('/:commentId', async (c) => {
  const subject = await loadPermissionSubject(c);
  const firebaseUser = c.get('firebaseUser');
  const commentId = c.req.param('commentId');
  const access = await requireCommentAccess(c, commentId);

  const isOwner = access.created_by === subject.user_id;
  if (!isOwner && !access.canModerate) {
    // Non-owner harus punya comment.moderate. Cek izin comment.update_own
    // otomatis lewat isOwner.
    throw Errors.forbidden('Anda tidak memiliki izin untuk mengubah komentar ini.');
  }
  if (isOwner) {
    const ownDecision = await hasPermission({
      db: c.env.DB,
      subject,
      permission: 'comment.update_own',
      context: { card_id: access.card_id },
    });
    if (!ownDecision.allowed && !access.canModerate) {
      throw Errors.forbidden('Anda tidak memiliki izin untuk mengubah komentar ini.');
    }
  }

  const input = validateUpdateCommentInput(await parseRequestJson(c));
  const requestHash = await hashRequestPayload({
    commentId, body: input.body,
    visibility_scope: input.visibility_scope ?? null,
    expected_revision: input.expected_revision,
  });
  const guard = await beginIdempotentMutation<{ comment: CommentRowView }>({
    db: c.env.DB,
    mutationId: input.mutation_id,
    actorId: subject.user_id,
    scope: 'comment.update',
    requestHash,
  });
  if (guard.kind === 'replay') return success(c, guard.response);

  const updateInput: {
    body: string;
    expected_revision: number;
    visibility_scope?: import('@new-trello/shared').CommentVisibilityScope;
  } = {
    body: input.body,
    expected_revision: input.expected_revision,
  };
  if (input.visibility_scope !== undefined) {
    updateInput.visibility_scope = input.visibility_scope;
  }

  const comment = await updateComment({
    db: c.env.DB,
    commentId,
    userId: subject.user_id,
    actorName: firebaseUser?.displayName ?? null,
    canModerate: access.canModerate,
    input: updateInput,
  });
  const response = { comment, message: 'Komentar berhasil diperbarui.' };
  await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
  return success(c, response);
});

commentRoutes.delete('/:commentId', async (c) => {
  const subject = await loadPermissionSubject(c);
  const firebaseUser = c.get('firebaseUser');
  const commentId = c.req.param('commentId');
  const access = await requireCommentAccess(c, commentId);

  const isOwner = access.created_by === subject.user_id;
  if (!isOwner && !access.canModerate) {
    throw Errors.forbidden('Anda tidak memiliki izin untuk menghapus komentar ini.');
  }
  if (isOwner) {
    const ownDecision = await hasPermission({
      db: c.env.DB,
      subject,
      permission: 'comment.delete_own',
      context: { card_id: access.card_id },
    });
    if (!ownDecision.allowed && !access.canModerate) {
      throw Errors.forbidden('Anda tidak memiliki izin untuk menghapus komentar ini.');
    }
  }

  const input = validateDeleteCommentInput(await parseRequestJson(c));
  const requestHash = await hashRequestPayload({
    commentId, action: 'delete',
    expected_revision: input.expected_revision,
  });
  const guard = await beginIdempotentMutation<{ comment: CommentRowView }>({
    db: c.env.DB,
    mutationId: input.mutation_id,
    actorId: subject.user_id,
    scope: 'comment.delete',
    requestHash,
  });
  if (guard.kind === 'replay') return success(c, guard.response);

  const comment = await softDeleteComment({
    db: c.env.DB,
    commentId,
    userId: subject.user_id,
    actorName: firebaseUser?.displayName ?? null,
    canModerate: access.canModerate,
    expectedRevision: input.expected_revision,
  });
  const response = { comment, message: 'Komentar berhasil dihapus.' };
  await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
  return success(c, response);
});
