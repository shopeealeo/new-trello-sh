// apps/web/src/lib/stores/comment-store.ts

import { writable, type Writable } from 'svelte/store';
import {
  createCardComment,
  deleteComment,
  listCardComments,
  updateComment,
  type CommentRow,
  type ListCardCommentsResponse,
} from '../api/comment-api.js';
import { createMutationId } from '../api/client.js';
import { ApiClientError } from '../api/errors.js';
import { toastStore } from './toast-store.js';
import type { RealtimeEventEnvelope } from '@new-trello/shared';

interface CardCommentState {
  comments: CommentRow[];
  loading: boolean;
  error: string | null;
  canComment: boolean;
  canModerate: boolean;
}

export interface CommentStoreState {
  byCard: Record<string, CardCommentState>;
}

const emptyCardState: CardCommentState = {
  comments: [],
  loading: false,
  error: null,
  canComment: false,
  canModerate: false,
};

const initialState: CommentStoreState = {
  byCard: {},
};

function friendly(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.friendlyMessage;
  return fallback;
}

function sortComments(a: CommentRow, b: CommentRow): number {
  if (a.created_at !== b.created_at) return a.created_at - b.created_at;
  return a.id < b.id ? -1 : 1;
}

function createCommentStore() {
  const inner: Writable<CommentStoreState> = writable(initialState);

  function patchCardState(
    cardId: string,
    patch: Partial<CardCommentState>,
  ): void {
    inner.update((s) => ({
      ...s,
      byCard: {
        ...s.byCard,
        [cardId]: { ...(s.byCard[cardId] ?? emptyCardState), ...patch },
      },
    }));
  }

  async function loadComments(cardId: string): Promise<void> {
    patchCardState(cardId, { loading: true, error: null });
    try {
      const result: ListCardCommentsResponse = await listCardComments(cardId);
      patchCardState(cardId, {
        comments: [...result.comments].sort(sortComments),
        canComment: result.can_comment,
        canModerate: result.can_moderate,
        loading: false,
        error: null,
      });
    } catch (err) {
      patchCardState(cardId, {
        loading: false,
        error: friendly(err, 'Gagal memuat komentar.'),
      });
    }
  }

  async function createComment(
    cardId: string,
    body: string,
  ): Promise<void> {
    const trimmed = body.trim();
    if (trimmed.length === 0) return;
    try {
      const result = await createCardComment(cardId, {
        id: createMutationId(),
        mutation_id: createMutationId(),
        body: trimmed,
      });
      inner.update((s) => {
        const current = s.byCard[cardId] ?? emptyCardState;
        const deduped = current.comments.filter((c) => c.id !== result.comment.id);
        return {
          ...s,
          byCard: {
            ...s.byCard,
            [cardId]: {
              ...current,
              comments: [...deduped, result.comment].sort(sortComments),
            },
          },
        };
      });
      toastStore.success('Komentar berhasil dikirim.');
    } catch (err) {
      toastStore.error(friendly(err, 'Gagal mengirim komentar.'));
      throw err;
    }
  }

  async function patchComment(
    cardId: string,
    commentId: string,
    body: string,
    expectedRevision: number,
  ): Promise<void> {
    try {
      const result = await updateComment(commentId, {
        mutation_id: createMutationId(),
        expected_revision: expectedRevision,
        body,
      });
      inner.update((s) => {
        const current = s.byCard[cardId] ?? emptyCardState;
        return {
          ...s,
          byCard: {
            ...s.byCard,
            [cardId]: {
              ...current,
              comments: current.comments.map((c) =>
                c.id === commentId ? result.comment : c,
              ),
            },
          },
        };
      });
      toastStore.success('Komentar berhasil diperbarui.');
    } catch (err) {
      toastStore.error(friendly(err, 'Gagal memperbarui komentar.'));
      throw err;
    }
  }

  async function removeComment(
    cardId: string,
    commentId: string,
    expectedRevision: number,
  ): Promise<void> {
    try {
      await deleteComment(commentId, createMutationId(), expectedRevision);
      inner.update((s) => {
        const current = s.byCard[cardId] ?? emptyCardState;
        return {
          ...s,
          byCard: {
            ...s.byCard,
            [cardId]: {
              ...current,
              comments: current.comments.filter((c) => c.id !== commentId),
            },
          },
        };
      });
      toastStore.success('Komentar berhasil dihapus.');
    } catch (err) {
      toastStore.error(friendly(err, 'Gagal menghapus komentar.'));
      throw err;
    }
  }

  /**
   * Apply event realtime (Tahap 12). Hanya memicu reload minimal saat event
   * komentar masuk dan kartu terkait sedang dipantau. Tidak melakukan apa pun
   * bila kartu tidak berada di cache.
   */
  function applyRealtimeCommentEvent(
    envelope: RealtimeEventEnvelope,
  ): void {
    if (envelope.entity_type !== 'comment') return;
    const payload = envelope.payload as { card_id?: string } | null;
    const cardId =
      (payload?.card_id as string | undefined) ?? null;
    if (!cardId) return;
    inner.update((s) => {
      const state = s.byCard[cardId];
      if (!state) return s;
      return {
        ...s,
        byCard: {
          ...s.byCard,
          [cardId]: { ...state, loading: state.loading },
        },
      };
    });
    // Refresh dari D1 (source of truth) — tidak menambahkan payload RTDB
    // sebagai authoritative.
    void loadComments(cardId);
  }

  return {
    subscribe: inner.subscribe,
    loadComments,
    createComment,
    updateComment: patchComment,
    deleteComment: removeComment,
    applyRealtimeCommentEvent,
    reset(): void {
      inner.set(initialState);
    },
  };
}

export const commentStore = createCommentStore();
