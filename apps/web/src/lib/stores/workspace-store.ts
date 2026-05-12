// apps/web/src/lib/stores/workspace-store.ts
//
// Sumber data terpusat untuk ruang kerja + anggota + undangan. Setelah setiap
// mutation, store memicu refresh ringan dan mengabari session-store untuk
// me-re-hydrate visible_workspaces bila perlu.

import { derived, get, writable, type Readable } from 'svelte/store';
import type {
  ListWorkspacesResponse,
  WorkspaceDetail,
  WorkspaceInvitation,
  WorkspaceMember,
  CreateWorkspaceInput,
  CreateWorkspaceInvitationInput,
  UpdateWorkspaceInput,
  UpdateWorkspaceMemberInput,
} from '../api/workspace-api.js';
import {
  acceptWorkspaceInvitation,
  archiveWorkspace as apiArchiveWorkspace,
  createWorkspace as apiCreateWorkspace,
  createWorkspaceInvitation as apiCreateInvitation,
  deleteWorkspace as apiDeleteWorkspace,
  getWorkspace,
  listWorkspaceInvitations,
  listWorkspaceMembers,
  listWorkspaces,
  removeWorkspaceMember as apiRemoveMember,
  restoreWorkspace as apiRestoreWorkspace,
  revokeWorkspaceInvitation as apiRevokeInvitation,
  updateWorkspace as apiUpdateWorkspace,
  updateWorkspaceMember as apiUpdateMember,
} from '../api/workspace-api.js';
import { ApiClientError } from '../api/errors.js';
import { createMutationId } from '../api/client.js';
import { translateApiErrorCode } from '../i18n/errors.js';
import type { VisibleBoard, VisibleWorkspace } from '../api/auth-api.js';
import type { BoardSummary } from '../api/board-api.js';

export interface WorkspaceStoreState {
  workspaces: VisibleWorkspace[];
  selectedWorkspaceId: string | null;
  visibleBoards: VisibleBoard[];
  detailedBoards: Record<string, BoardSummary[]>;
  detail: Record<string, WorkspaceDetail>;
  members: Record<string, WorkspaceMember[]>;
  invitations: Record<string, WorkspaceInvitation[]>;
  loadingWorkspaceId: string | null;
  loadError: string | null;
  canCreateWorkspace: boolean;
}

const initialState: WorkspaceStoreState = {
  workspaces: [],
  selectedWorkspaceId: null,
  visibleBoards: [],
  detailedBoards: {},
  detail: {},
  members: {},
  invitations: {},
  loadingWorkspaceId: null,
  loadError: null,
  canCreateWorkspace: false,
};

function friendlyMessage(err: unknown): string {
  if (err instanceof ApiClientError) return err.friendlyMessage;
  return translateApiErrorCode('UNKNOWN');
}

function createWorkspaceStore() {
  const inner = writable<WorkspaceStoreState>(initialState);

  return {
    subscribe: inner.subscribe,

    hydrateFromSession(params: {
      workspaces: VisibleWorkspace[];
      boards: VisibleBoard[];
      canCreateWorkspace?: boolean;
    }): void {
      inner.update((s) => {
        const hadSelection =
          s.selectedWorkspaceId &&
          params.workspaces.some((w) => w.id === s.selectedWorkspaceId);
        const fallback = params.workspaces[0]?.id ?? null;
        return {
          ...s,
          workspaces: params.workspaces,
          visibleBoards: params.boards,
          selectedWorkspaceId: hadSelection ? s.selectedWorkspaceId : fallback,
          canCreateWorkspace:
            params.canCreateWorkspace ?? s.canCreateWorkspace,
        };
      });
    },

    selectWorkspace(workspaceId: string | null): void {
      inner.update((s) => ({ ...s, selectedWorkspaceId: workspaceId }));
    },

    async loadWorkspaces(): Promise<ListWorkspacesResponse | null> {
      try {
        const result = await listWorkspaces();
        inner.update((s) => ({
          ...s,
          workspaces: result.workspaces.map((w) => ({
            id: w.id,
            name: w.name,
            slug: w.slug,
            role: w.role,
            access_scope: w.access_scope,
          })),
          canCreateWorkspace: result.can_create_workspace,
        }));
        return result;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendlyMessage(err) }));
        return null;
      }
    },

    async loadWorkspaceDetail(workspaceId: string): Promise<WorkspaceDetail | null> {
      try {
        const { workspace } = await getWorkspace(workspaceId);
        inner.update((s) => ({
          ...s,
          detail: { ...s.detail, [workspaceId]: workspace },
        }));
        return workspace;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendlyMessage(err) }));
        return null;
      }
    },

    async loadWorkspaceMembers(
      workspaceId: string,
    ): Promise<WorkspaceMember[] | null> {
      try {
        const { members } = await listWorkspaceMembers(workspaceId);
        inner.update((s) => ({
          ...s,
          members: { ...s.members, [workspaceId]: members },
        }));
        return members;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendlyMessage(err) }));
        return null;
      }
    },

    async loadWorkspaceInvitations(
      workspaceId: string,
    ): Promise<WorkspaceInvitation[] | null> {
      try {
        const { invitations } = await listWorkspaceInvitations(workspaceId);
        inner.update((s) => ({
          ...s,
          invitations: { ...s.invitations, [workspaceId]: invitations },
        }));
        return invitations;
      } catch (err) {
        inner.update((s) => ({ ...s, loadError: friendlyMessage(err) }));
        return null;
      }
    },

    async createWorkspace(
      input: Omit<CreateWorkspaceInput, 'id' | 'mutation_id'> & {
        id?: string;
      },
    ): Promise<{ workspace: WorkspaceDetail }> {
      const payload: CreateWorkspaceInput = {
        id: input.id ?? createMutationId(),
        mutation_id: createMutationId(),
        name: input.name,
        description: input.description,
      };
      const result = await apiCreateWorkspace(payload);
      inner.update((s) => ({
        ...s,
        detail: { ...s.detail, [result.workspace.id]: result.workspace },
      }));
      return result;
    },

    async updateWorkspace(
      workspaceId: string,
      input: Omit<UpdateWorkspaceInput, 'mutation_id'>,
    ): Promise<{ workspace: WorkspaceDetail }> {
      const result = await apiUpdateWorkspace(workspaceId, {
        ...input,
        mutation_id: createMutationId(),
      });
      inner.update((s) => ({
        ...s,
        detail: { ...s.detail, [workspaceId]: result.workspace },
      }));
      return result;
    },

    async archiveWorkspace(
      workspaceId: string,
      expectedRevision: number,
    ): Promise<{ workspace: WorkspaceDetail; message: string }> {
      const result = await apiArchiveWorkspace(
        workspaceId,
        createMutationId(),
        expectedRevision,
      );
      inner.update((s) => ({
        ...s,
        detail: { ...s.detail, [workspaceId]: result.workspace },
      }));
      return result;
    },

    async restoreWorkspace(
      workspaceId: string,
      expectedRevision: number,
    ): Promise<{ workspace: WorkspaceDetail; message: string }> {
      const result = await apiRestoreWorkspace(
        workspaceId,
        createMutationId(),
        expectedRevision,
      );
      inner.update((s) => ({
        ...s,
        detail: { ...s.detail, [workspaceId]: result.workspace },
      }));
      return result;
    },

    async deleteWorkspace(
      workspaceId: string,
      expectedRevision: number,
    ): Promise<{ workspace: WorkspaceDetail; message: string }> {
      const result = await apiDeleteWorkspace(
        workspaceId,
        createMutationId(),
        expectedRevision,
      );
      inner.update((s) => {
        const nextDetail = { ...s.detail };
        delete nextDetail[workspaceId];
        const nextMembers = { ...s.members };
        delete nextMembers[workspaceId];
        const nextInvites = { ...s.invitations };
        delete nextInvites[workspaceId];
        const nextBoards = { ...s.detailedBoards };
        delete nextBoards[workspaceId];
        return {
          ...s,
          detail: nextDetail,
          members: nextMembers,
          invitations: nextInvites,
          detailedBoards: nextBoards,
          workspaces: s.workspaces.filter((w) => w.id !== workspaceId),
          selectedWorkspaceId:
            s.selectedWorkspaceId === workspaceId
              ? s.workspaces.find((w) => w.id !== workspaceId)?.id ?? null
              : s.selectedWorkspaceId,
        };
      });
      return result;
    },

    async inviteWorkspaceMember(
      workspaceId: string,
      input: Omit<CreateWorkspaceInvitationInput, 'id' | 'mutation_id'>,
    ): Promise<{ invitation: WorkspaceInvitation; message: string }> {
      const payload: CreateWorkspaceInvitationInput = {
        ...input,
        id: createMutationId(),
        mutation_id: createMutationId(),
      };
      const result = await apiCreateInvitation(workspaceId, payload);
      inner.update((s) => {
        const existing = s.invitations[workspaceId] ?? [];
        const filtered = existing.filter((i) => i.id !== result.invitation.id);
        return {
          ...s,
          invitations: {
            ...s.invitations,
            [workspaceId]: [result.invitation, ...filtered],
          },
        };
      });
      return result;
    },

    async revokeWorkspaceInvitation(
      workspaceId: string,
      invitationId: string,
    ): Promise<{ invitation: WorkspaceInvitation; message: string }> {
      const result = await apiRevokeInvitation(
        workspaceId,
        invitationId,
        createMutationId(),
      );
      inner.update((s) => {
        const existing = s.invitations[workspaceId] ?? [];
        return {
          ...s,
          invitations: {
            ...s.invitations,
            [workspaceId]: existing.map((i) =>
              i.id === invitationId ? result.invitation : i,
            ),
          },
        };
      });
      return result;
    },

    async acceptWorkspaceInvitation(invitationId: string): Promise<void> {
      await acceptWorkspaceInvitation(invitationId, createMutationId());
    },

    async updateWorkspaceMember(
      workspaceId: string,
      userId: string,
      input: Omit<UpdateWorkspaceMemberInput, 'mutation_id'>,
    ): Promise<{ member: WorkspaceMember }> {
      const result = await apiUpdateMember(workspaceId, userId, {
        ...input,
        mutation_id: createMutationId(),
      });
      inner.update((s) => {
        const existing = s.members[workspaceId] ?? [];
        return {
          ...s,
          members: {
            ...s.members,
            [workspaceId]: existing.map((m) =>
              m.user_id === userId ? result.member : m,
            ),
          },
        };
      });
      return result;
    },

    async removeWorkspaceMember(
      workspaceId: string,
      userId: string,
    ): Promise<{ message: string }> {
      const result = await apiRemoveMember(
        workspaceId,
        userId,
        createMutationId(),
      );
      inner.update((s) => {
        const existing = s.members[workspaceId] ?? [];
        return {
          ...s,
          members: {
            ...s.members,
            [workspaceId]: existing.filter((m) => m.user_id !== userId),
          },
        };
      });
      return result;
    },

    setDetailedBoards(workspaceId: string, boards: BoardSummary[]): void {
      inner.update((s) => ({
        ...s,
        detailedBoards: { ...s.detailedBoards, [workspaceId]: boards },
      }));
    },

    /**
     * Kompatibilitas Tahap 9: pastikan cache `detailedBoards[workspaceId]`
     * terisi. Sekarang delegasi ke board-store.loadBoards agar sumber data
     * konsisten di satu tempat.
     */
    async ensureBoardsLoaded(workspaceId: string): Promise<void> {
      const state = get(inner);
      if (state.detailedBoards[workspaceId]) return;
      inner.update((s) => ({
        ...s,
        loadingWorkspaceId: workspaceId,
        loadError: null,
      }));
      try {
        const { listBoards } = await import('../api/board-api.js');
        const { boards } = await listBoards(workspaceId);
        inner.update((s) => ({
          ...s,
          detailedBoards: { ...s.detailedBoards, [workspaceId]: boards },
          loadingWorkspaceId:
            s.loadingWorkspaceId === workspaceId
              ? null
              : s.loadingWorkspaceId,
        }));
      } catch (err) {
        inner.update((s) => ({
          ...s,
          loadingWorkspaceId:
            s.loadingWorkspaceId === workspaceId
              ? null
              : s.loadingWorkspaceId,
          loadError: friendlyMessage(err),
        }));
      }
    },

    reset(): void {
      inner.set(initialState);
    },

    snapshot(): WorkspaceStoreState {
      return get(inner);
    },
  };
}

export const workspaceStore = createWorkspaceStore();

export const selectedWorkspaceStore: Readable<VisibleWorkspace | null> = derived(
  workspaceStore,
  ($s) => {
    if (!$s.selectedWorkspaceId) return null;
    return (
      $s.workspaces.find((w) => w.id === $s.selectedWorkspaceId) ?? null
    );
  },
);

export const visibleBoardsForSelectedWorkspaceStore: Readable<VisibleBoard[]> =
  derived(workspaceStore, ($s) => {
    if (!$s.selectedWorkspaceId) return [];
    return $s.visibleBoards.filter(
      (b) => b.workspace_id === $s.selectedWorkspaceId,
    );
  });
