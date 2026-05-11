// apps/worker/src/index.ts
//
// Cloudflare Worker entrypoint. Routes are mounted under /health, /auth.

import { Hono } from 'hono';
import type { Env } from './env.js';
import { corsMiddleware } from './http/cors.js';
import { securityHeaders } from './http/security-headers.js';
import { ApiError } from './http/errors.js';
import { failure, failureFromUnknown } from './http/response.js';
import { handleScheduled, type ScheduledEventLike } from './cron/cron-dispatcher.js';
import { authRoutes } from './routes/auth.js';
import {
  attachmentRoutes,
  cardAttachmentRoutes,
} from './routes/attachments.js';
import {
  boardActivityRoutes,
  cardActivityRoutes,
  workspaceActivityRoutes,
} from './routes/activity.js';
import {
  boardInvitationAcceptRoutes,
  boardInvitationRoutes,
} from './routes/board-invitations.js';
import { boardMemberRoutes } from './routes/board-members.js';
import { boardPermissionRoutes } from './routes/board-permissions.js';
import { boardRoutes, workspaceScopedBoardRoutes } from './routes/boards.js';
import { cardRoutes, listScopedCardRoutes } from './routes/cards.js';
import { cardCommentsRoutes, commentRoutes } from './routes/comments.js';
import { commandCenterRoutes } from './routes/command-center.js';
import { automationRoutes } from './routes/automations.js';
import { healthRoutes } from './routes/health.js';
import { internalJobsRoutes } from './routes/internal-jobs.js';
import { kanbanRoutes } from './routes/kanban.js';
import { boardScopedListRoutes, listRoutes } from './routes/lists.js';
import { boardLabelRoutes, cardLabelRoutes, labelRoutes } from './routes/labels.js';
import { mediaRoutes } from './routes/media.js';
import { permissionRoutes } from './routes/permissions.js';
import { profileRoutes } from './routes/profile.js';
import { realtimeRoutes } from './routes/realtime.js';
import { workspaceRoutes } from './routes/workspaces.js';
import {
  invitationAcceptRoutes,
  workspaceInvitationRoutes,
} from './routes/workspace-invitations.js';
import { workspaceMemberRoutes } from './routes/workspace-members.js';

const app = new Hono<{ Bindings: Env }>();

app.use('*', corsMiddleware());
app.use('*', securityHeaders());

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return failure(c, err);
  }
  return failureFromUnknown(c, err);
});

app.notFound((c) => {
  return c.json(
    {
      ok: false as const,
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint tidak ditemukan.',
      },
    },
    404,
  );
});

app.route('/health', healthRoutes);
app.route('/auth', authRoutes);
app.route('/permissions', permissionRoutes);
app.route('/profile', profileRoutes);
app.route('/workspaces', workspaceRoutes);
app.route('/workspaces', workspaceInvitationRoutes);
app.route('/workspaces', workspaceMemberRoutes);
app.route('/workspaces', workspaceScopedBoardRoutes);
app.route('/workspaces', workspaceActivityRoutes);
app.route('/boards', boardRoutes);
app.route('/boards', boardInvitationRoutes);
app.route('/boards', boardMemberRoutes);
app.route('/boards', boardPermissionRoutes);
app.route('/boards', boardScopedListRoutes);
app.route('/boards', kanbanRoutes);
app.route('/boards', boardActivityRoutes);
app.route('/lists', listRoutes);
app.route('/lists', listScopedCardRoutes);
app.route('/cards', cardRoutes);
app.route('/cards', cardActivityRoutes);
app.route('/cards', cardCommentsRoutes);
app.route('/cards', cardAttachmentRoutes);
app.route('/cards', cardLabelRoutes);
app.route('/comments', commentRoutes);
app.route('/attachments', attachmentRoutes);
app.route('/labels', labelRoutes);
app.route('/boards', boardLabelRoutes);
app.route('/command-center', commandCenterRoutes);
app.route('/invitations', invitationAcceptRoutes);
app.route('/invitations', boardInvitationAcceptRoutes);
app.route('/internal/realtime', realtimeRoutes);
app.route('/internal/media', mediaRoutes);
app.route('/internal/jobs', internalJobsRoutes);
app.route('/', automationRoutes);
// /me is exposed via the auth router (authRoutes) mounted above;
// mount it again at root so both '/auth/me' and '/me' work.
app.route('/', authRoutes);

export default {
  fetch: app.fetch,
  async scheduled(
    event: ScheduledEventLike,
    env: Env,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<void> {
    ctx.waitUntil(handleScheduled(event, env));
  },
};
