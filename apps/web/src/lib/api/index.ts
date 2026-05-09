// apps/web/src/lib/api/index.ts

export { apiGet, apiPost, apiPatch, apiDelete, createMutationId } from './client.js';
export { ApiClientError } from './errors.js';
export type { ApiCallOptions, ApiEnvelope, ApiFailure, ApiSuccess } from './types.js';
export {
  createSession,
  getMe,
  type SessionPayload,
  type SessionUser,
  type VisibleBoard,
  type VisibleWorkspace,
} from './auth-api.js';
export {
  listWorkspaces,
  getWorkspace,
  type ListWorkspacesResponse,
  type WorkspaceDetail,
} from './workspace-api.js';
export {
  listBoardsForWorkspace,
  getBoard,
  type BoardSummary,
} from './board-api.js';
export {
  getEffectivePermissions,
  type EffectivePermissionsResponse,
} from './permission-api.js';
