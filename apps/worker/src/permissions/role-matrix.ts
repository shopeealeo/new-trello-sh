// apps/worker/src/permissions/role-matrix.ts
//
// Re-exports the shared role matrices from @new-trello/shared for ergonomic
// import from Worker code.

export {
  BOARD_ROLE_MATRIX,
  CHAT_ROOM_ROLE_MATRIX,
  WORKSPACE_ROLE_MATRIX,
  getBoardRoleDefaults,
  getChatRoomRoleDefaults,
  getWorkspaceRoleDefaults,
} from '@new-trello/shared';
