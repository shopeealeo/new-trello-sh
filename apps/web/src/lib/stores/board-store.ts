// apps/web/src/lib/stores/board-store.ts
//
// State per-papan: detail, daftar anggota, daftar undangan, dan cache override
// izin per-user untuk editor izin. Semua mutation selalu:
//  - memakai mutation_id (via createMutationId di API client),
//  - memperbarui cache store setelah sukses,
//  - membiarkan komponen menangani toast + error via try/catch.

import { writable } from 'svelte/store';
import {
  archiveBoard as apiArchiveBoard,
  createBoard as apiCreateBoard,
  createBoardInvitation as apiCreateInvite,
  deleteBoard as apiDeleteBoard,
  getBoard,
  getBoardUserPermissions,
  listBoardInvitations,
  listBoardMembers,
  listBoards,
  removeBoardMember as apiRemoveMember,
  removeBoardPermissionOverride as apiRevokeOverride,
  restoreBoard as apiRestoreBoard,
  revokeBoardInvitation as apiRevokeInvite,
  setBoardPermissionOverride as apiUpsertOverride,
  updateBoard as apiUpdateBoard,
  updateBoardMember as apiUpdateMember,
  type BoardDetail,
  type BoardInvitation,
  type BoardMember,
  type BoardSummary,
  type BoardUserPermissionsResponse,
  type CreateBoardInput,
  type CreateBoardInvitationInput,
  type UpdateBoardInput,
  type UpdateBoardMemberInput,
  type SetBoardPermissionOverrideInput,
} from '../api/board-api.js';
import { ApiClientError } from '../api/errors.js';
import { createMutationId } from '../api/client.js';
import { translateApiErrorCode } from '../i18n/errors.js';

interface BoardStoreState {
  /** Daftar papan per workspace (cache), diisi lewat loadBoards. */
  byWorkspace: Record<string, BoardSummary[]>;
  /** Detail papan (cache). */
  detail: Record<string, BoardDetail>;
  /** Anggota per papan. */
  members: Record<string, BoardMember[]>;
  /** Undangan per papan. */
  invitations: Record<string, BoardInvitation[]>;
  /** Cache override izin per papan per user. */
  userPermissions: Record<string, BoardUserPermissionsResponse>;
  selectedBoardId: string | null;
  loadError: string | null;
}

const initialState: BoardStoreState = {
  byWorkspace: {},
  detail: {},
  members: {},
  invitations: {},
  userPermissions: {},
  selectedBoardId: null,
  loadError: null,
};

function permKey(boardId: string, userId: string): string {
  return `${boardId}:${userId}`;
}

function friendly(err: unknown): string {
  if (err instanceof ApiClientError) return err.friendlyMessage;
  return translateApiErrorCode('UNKNOWN');
}

function createBoardStore() {
  const inner = writable<BoardStoreState>(initialState);

  return {
    subscribe: inner.subscribe,

    selectBoard(boardId: string | null): void {
      inner.update((s) => ({ ...s, selectedBoardId: boardId }));
    },

    async loadBoards(
      workspaceId: string,
    ): Promise<BoardSummary[] | null> {
      try {
        const { boards } = await listBoards(workspaceId);
        inner.update((s) => ({
          ...s,
          byWorkspace: { ...s.byWorkspace, [workspaceId]: boards },
        }));
        return boards;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendly(err) }));
        return null;
      }
    },    async loadBoardDetail(boardId: string): Promise<BoardDetail | null> {
      try {
        const { board } = await getBoard(boardId);
        inner.update((s) => ({
          ...s,
          detail: { ...s.detail, [boardId]: board },
        }));
        return board;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendly(err) }));
        return null;
      }
    },

    async createBoard(
      workspaceId: string,
      input: Omit<CreateBoardInput, 'id' | 'mutation_id'> & { id?: string },
    ): Promise<{ board: BoardDetail }> {
      const payload: CreateBoardInput = {
        id: input.id ?? createMutationId(),
        mutation_id: createMutationId(),
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        position: input.position,
      };
      const result = await apiCreateBoard(workspaceId, payload);
      inner.update((s) => {
        const existing = s.byWorkspace[workspaceId] ?? [];
        const summary: BoardSummary = {
          id: result.board.id,
          workspace_id: result.board.workspace_id,
          name: result.board.name,
          slug: result.board.slug,
          description: result.board.description,
          visibility: result.board.visibility,
          position: result.board.position,
          board_role: result.board.board_role,
          member_status: result.board.member_status,
          created_at: result.board.created_at,
          updated_at: result.board.updated_at,
          archived_at: result.board.archived_at,
          list_count: result.board.list_count,
          card_count: result.board.card_count,
          member_count: result.board.member_count,
        };
        return {
          ...s,
          detail: { ...s.detail, [result.board.id]: result.board },
          byWorkspace: {
            ...s.byWorkspace,
            [workspaceId]: [...existing, summary],
          },
        };
      });
      return result;
    },

    async updateBoard(
      boardId: string,
      input: Omit<UpdateBoardInput, 'mutation_id'>,
    ): Promise<{ board: BoardDetail }> {
      const result = await apiUpdateBoard(boardId, {
        ...input,
        mutation_id: createMutationId(),
      });
      inner.update((s) => {
        const workspaceId = result.board.workspace_id;
        const list = s.byWorkspace[workspaceId] ?? [];
        return {
          ...s,
          detail: { ...s.detail, [boardId]: result.board },
          byWorkspace: {
            ...s.byWorkspace,
            [workspaceId]: list.map((b) =>
              b.id === boardId
                ? {
                    ...b,
                    name: result.board.name,
                    slug: result.board.slug,
                    description: result.board.description,
                    visibility: result.board.visibility,
                    updated_at: result.board.updated_at,
                  }
                : b,
            ),
          },
        };
      });
      return result;
    },

    async archiveBoard(
      boardId: string,
      expectedRevision: number,
    ): Promise<{ board: BoardDetail; message: string }> {
      const result = await apiArchiveBoard(
        boardId,
        createMutationId(),
        expectedRevision,
      );
      inner.update((s) => ({
        ...s,
        detail: { ...s.detail, [boardId]: result.board },
      }));
      return result;
    },

    async restoreBoard(
      boardId: string,
      expectedRevision: number,
    ): Promise<{ board: BoardDetail; message: string }> {
      const result = await apiRestoreBoard(
        boardId,
        createMutationId(),
        expectedRevision,
      );
      inner.update((s) => ({
        ...s,
        detail: { ...s.detail, [boardId]: result.board },
      }));
      return result;
    },

    async deleteBoard(
      boardId: string,
      expectedRevision: number,
    ): Promise<{ board: BoardDetail; message: string }> {
      const result = await apiDeleteBoard(
        boardId,
        createMutationId(),
        expectedRevision,
      );
      inner.update((s) => {
        const workspaceId = result.board.workspace_id;
        const list = s.byWorkspace[workspaceId] ?? [];
        const nextDetail = { ...s.detail };
        delete nextDetail[boardId];
        return {
          ...s,
          detail: nextDetail,
          byWorkspace: {
            ...s.byWorkspace,
            [workspaceId]: list.filter((b) => b.id !== boardId),
          },
        };
      });
      return result;
    },

    async loadBoardMembers(boardId: string): Promise<BoardMember[] | null> {
      try {
        const { members } = await listBoardMembers(boardId);
        inner.update((s) => ({
          ...s,
          members: { ...s.members, [boardId]: members },
        }));
        return members;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendly(err) }));
        return null;
      }
    },

    async loadBoardInvitations(
      boardId: string,
    ): Promise<BoardInvitation[] | null> {
      try {
        const { invitations } = await listBoardInvitations(boardId);
        inner.update((s) => ({
          ...s,
          invitations: { ...s.invitations, [boardId]: invitations },
        }));
        return invitations;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendly(err) }));
        return null;
      }
    },

    async inviteBoardMember(
      boardId: string,
      input: Omit<CreateBoardInvitationInput, 'id' | 'mutation_id'>,
    ): Promise<{ invitation: BoardInvitation; message: string }> {
      const payload: CreateBoardInvitationInput = {
        ...input,
        id: createMutationId(),
        mutation_id: createMutationId(),
      };
      const result = await apiCreateInvite(boardId, payload);
      inner.update((s) => {
        const existing = s.invitations[boardId] ?? [];
        const filtered = existing.filter((i) => i.id !== result.invitation.id);
        return {
          ...s,
          invitations: {
            ...s.invitations,
            [boardId]: [result.invitation, ...filtered],
          },
        };
      });
      return result;
    },

    async revokeBoardInvitation(
      boardId: string,
      invitationId: string,
    ): Promise<{ invitation: BoardInvitation; message: string }> {
      const result = await apiRevokeInvite(
        boardId,
        invitationId,
        createMutationId(),
      );
      inner.update((s) => {
        const existing = s.invitations[boardId] ?? [];
        return {
          ...s,
          invitations: {
            ...s.invitations,
            [boardId]: existing.map((i) =>
              i.id === invitationId ? result.invitation : i,
            ),
          },
        };
      });
      return result;
    },

    async updateBoardMember(
      boardId: string,
      userId: string,
      input: Omit<UpdateBoardMemberInput, 'mutation_id'>,
    ): Promise<{ member: BoardMember }> {
      const result = await apiUpdateMember(boardId, userId, {
        ...input,
        mutation_id: createMutationId(),
      });
      inner.update((s) => {
        const existing = s.members[boardId] ?? [];
        return {
          ...s,
          members: {
            ...s.members,
            [boardId]: existing.map((m) =>
              m.user_id === userId ? result.member : m,
            ),
          },
        };
      });
      return result;
    },

    async removeBoardMember(
      boardId: string,
      userId: string,
    ): Promise<{ message: string }> {
      const result = await apiRemoveMember(
        boardId,
        userId,
        createMutationId(),
      );
      inner.update((s) => {
        const existing = s.members[boardId] ?? [];
        return {
          ...s,
          members: {
            ...s.members,
            [boardId]: existing.filter((m) => m.user_id !== userId),
          },
        };
      });
      return result;
    },

    async loadBoardUserPermissions(
      boardId: string,
      userId: string,
    ): Promise<BoardUserPermissionsResponse | null> {
      try {
        const result = await getBoardUserPermissions(boardId, userId);
        inner.update((s) => ({
          ...s,
          userPermissions: {
            ...s.userPermissions,
            [permKey(boardId, userId)]: result,
          },
        }));
        return result;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendly(err) }));
        return null;
      }
    },

    async setBoardPermissionOverride(
      boardId: string,
      userId: string,
      permissionKey: string,
      input: Omit<SetBoardPermissionOverrideInput, 'mutation_id'>,
    ): Promise<void> {
      await apiUpsertOverride(boardId, userId, permissionKey, {
        ...input,
        mutation_id: createMutationId(),
      });
      await this.loadBoardUserPermissions(boardId, userId);
    },

    async removeBoardPermissionOverride(
      boardId: string,
      userId: string,
      permissionKey: string,
    ): Promise<void> {
      await apiRevokeOverride(
        boardId,
        userId,
        permissionKey,
        createMutationId(),
      );
      await this.loadBoardUserPermissions(boardId, userId);
    },

    reset(): void {
      inner.set(initialState);
    },
  };
}

export const boardStore = createBoardStore();
