// apps/worker/src/boards/board-idempotency.ts
//
// Re-export the generic idempotency helper (implemented in Tahap 7) so Tahap 8
// routes can import from a board-scoped path without duplicating logic.

export {
  beginIdempotentMutation,
  completeIdempotentMutation,
  failIdempotentMutation,
  hashRequestPayload,
} from '../workspaces/workspace-idempotency.js';
