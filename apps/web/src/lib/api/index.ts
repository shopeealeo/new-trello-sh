// apps/web/src/lib/api/index.ts

export {
  apiGet,
  apiPost,
  apiPatch,
  apiPut,
  apiDelete,
  createMutationId,
} from './client.js';
export { ApiClientError } from './errors.js';
export type {
  ApiCallOptions,
  ApiEnvelope,
  ApiFailure,
  ApiSuccess,
} from './types.js';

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
  createWorkspace,
  updateWorkspace,
  archiveWorkspace,
  restoreWorkspace,
  deleteWorkspace,
  listWorkspaceInvitations,
  createWorkspaceInvitation,
  revokeWorkspaceInvitation,
  acceptWorkspaceInvitation,
  listWorkspaceMembers,
  updateWorkspaceMember,
  removeWorkspaceMember,
  type WorkspaceDetail,
  type WorkspaceMember,
  type WorkspaceInvitation,
  type ListWorkspacesResponse,
  type CreateWorkspaceInput,
  type UpdateWorkspaceInput,
  type CreateWorkspaceInvitationInput,
  type UpdateWorkspaceMemberInput,
} from './workspace-api.js';

export {
  listBoards,
  createBoard,
  getBoard,
  updateBoard,
  archiveBoard,
  restoreBoard,
  deleteBoard,
  listBoardInvitations,
  createBoardInvitation,
  revokeBoardInvitation,
  acceptBoardInvitation,
  listBoardMembers,
  updateBoardMember,
  removeBoardMember,
  getBoardUserPermissions,
  setBoardPermissionOverride,
  removeBoardPermissionOverride,
  type BoardSummary,
  type BoardDetail,
  type BoardRole,
  type BoardVisibility,
  type BoardMember,
  type BoardInvitation,
  type BoardPermissionOverride,
  type BoardUserPermissionsResponse,
  type CreateBoardInput,
  type UpdateBoardInput,
  type CreateBoardInvitationInput,
  type UpdateBoardMemberInput,
  type SetBoardPermissionOverrideInput,
} from './board-api.js';

export {
  getEffectivePermissions,
  type EffectivePermissionsResponse,
} from './permission-api.js';
