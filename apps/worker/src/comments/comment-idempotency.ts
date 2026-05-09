// apps/worker/src/comments/comment-idempotency.ts
//
// Re-export idempotency helper Tahap 7 (sama dengan kanban / workspace).
export {
  beginIdempotentMutation,
  completeIdempotentMutation,
  failIdempotentMutation,
  hashRequestPayload,
} from '../workspaces/workspace-idempotency.js';
