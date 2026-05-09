// apps/web/src/lib/stores/media-store.ts
//
// Svelte store untuk lampiran kartu Tahap 14. Menyimpan daftar attachment per
// kartu, state upload optimistic, dan menerapkan event realtime dari Tahap 12.

import { writable } from 'svelte/store';
import {
  deleteAttachment,
  listCardAttachments,
  uploadCardAttachment,
  type AttachmentItem,
  type UploadAttachmentInput,
} from '$lib/api/media-api.js';
import { createMutationId } from '$lib/api/client.js';
import { ApiClientError } from '$lib/api/errors.js';

export interface OptimisticUpload {
  id: string;
  mutation_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  local_preview_url: string;
  started_at: number;
  progress: 'uploading' | 'processing' | 'done' | 'failed';
  error_message?: string;
}

export interface CardAttachmentsState {
  loading: boolean;
  loaded: boolean;
  items: AttachmentItem[];
  can_upload: boolean;
  can_moderate: boolean;
  error: string | null;
  uploading: OptimisticUpload[];
}

interface MediaStoreState {
  byCard: Record<string, CardAttachmentsState>;
}

const INITIAL: MediaStoreState = { byCard: {} };

function emptyForCard(): CardAttachmentsState {
  return {
    loading: false,
    loaded: false,
    items: [],
    can_upload: false,
    can_moderate: false,
    error: null,
    uploading: [],
  };
}

function createMediaStore() {
  const { subscribe, update, set } = writable<MediaStoreState>(INITIAL);

  function updateCard(
    cardId: string,
    mutator: (state: CardAttachmentsState) => CardAttachmentsState,
  ) {
    update((s) => {
      const prev = s.byCard[cardId] ?? emptyForCard();
      return { byCard: { ...s.byCard, [cardId]: mutator(prev) } };
    });
  }

  async function load(cardId: string): Promise<void> {
    updateCard(cardId, (prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await listCardAttachments(cardId);
      updateCard(cardId, (prev) => ({
        ...prev,
        loading: false,
        loaded: true,
        items: res.attachments,
        can_upload: res.can_upload,
        can_moderate: res.can_moderate,
        error: null,
      }));
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memuat lampiran.';
      updateCard(cardId, (prev) => ({
        ...prev,
        loading: false,
        loaded: prev.loaded,
        error: message,
      }));
    }
  }

  async function upload(
    cardId: string,
    params: Omit<UploadAttachmentInput, 'id' | 'mutation_id'> & {
      file: File | Blob;
      filename: string;
    },
  ): Promise<AttachmentItem | null> {
    const id = createMutationId();
    const mutationId = createMutationId();
    const localUrl = URL.createObjectURL(params.file);
    const optimistic: OptimisticUpload = {
      id,
      mutation_id: mutationId,
      filename: params.filename,
      mime_type:
        params.file instanceof File && params.file.type
          ? params.file.type
          : 'application/octet-stream',
      size_bytes: params.file.size,
      local_preview_url: localUrl,
      started_at: Date.now(),
      progress: 'uploading',
    };
    updateCard(cardId, (prev) => ({
      ...prev,
      uploading: [...prev.uploading, optimistic],
      error: null,
    }));

    try {
      const res = await uploadCardAttachment(cardId, {
        id,
        mutation_id: mutationId,
        file: params.file,
        filename: params.filename,
        source: params.source,
        ...(params.caption !== undefined ? { caption: params.caption } : {}),
      });
      updateCard(cardId, (prev) => ({
        ...prev,
        items: upsertAttachment(prev.items, res.attachment),
        uploading: prev.uploading.filter((u) => u.id !== id),
      }));
      URL.revokeObjectURL(localUrl);
      return res.attachment;
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal mengunggah lampiran.';
      updateCard(cardId, (prev) => ({
        ...prev,
        uploading: prev.uploading.map((u) =>
          u.id === id
            ? { ...u, progress: 'failed', error_message: message }
            : u,
        ),
        error: message,
      }));
      // Hapus entry failed setelah jeda pendek agar user sempat membaca.
      setTimeout(() => {
        updateCard(cardId, (prev) => ({
          ...prev,
          uploading: prev.uploading.filter((u) => u.id !== id),
        }));
        URL.revokeObjectURL(localUrl);
      }, 3500);
      return null;
    }
  }

  async function deleteOne(
    cardId: string,
    attachment: AttachmentItem,
  ): Promise<void> {
    const snapshot = attachment;
    const mutationId = createMutationId();
    updateCard(cardId, (prev) => ({
      ...prev,
      items: prev.items.filter((a) => a.id !== attachment.id),
    }));
    try {
      await deleteAttachment(attachment.id, {
        mutation_id: mutationId,
        expected_revision: snapshot.server_revision,
      });
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal menghapus lampiran.';
      // Rollback
      updateCard(cardId, (prev) => ({
        ...prev,
        items: upsertAttachment(prev.items, snapshot),
        error: message,
      }));
      throw err;
    }
  }

  function applyRealtimeAttachmentEvent(event: {
    entity_type: string;
    action: string;
    entity_id: string;
    workspace_id: string;
    board_id: string | null;
    payload?: Record<string, unknown>;
    after?: Record<string, unknown>;
    mutation_id: string | null;
  }): void {
    if (event.entity_type !== 'attachment') return;
    const cardIdRaw =
      (event.payload && (event.payload.card_id as string | undefined)) ??
      (event.after && (event.after.card_id as string | undefined));
    if (!cardIdRaw) return;
    const cardId = cardIdRaw;
    update((s) => {
      const prev = s.byCard[cardId];
      if (!prev) return s; // belum dimuat untuk kartu ini.
      switch (event.action) {
        case 'created': {
          // Tunggu load berikutnya. Kita hanya trigger refresh ringan.
          void load(cardId);
          return s;
        }
        case 'updated': {
          const next = prev.items.map((item) =>
            item.id === event.entity_id
              ? {
                  ...item,
                  canonical_provider:
                    (event.after?.canonical_provider as
                      | AttachmentItem['canonical_provider']
                      | undefined) ?? item.canonical_provider,
                  canonical_url:
                    (event.after?.canonical_url as string | null | undefined) ??
                    item.canonical_url,
                  thumbnail_url:
                    (event.after?.thumbnail_url as string | null | undefined) ??
                    item.thumbnail_url,
                  upload_status:
                    (event.after?.upload_status as
                      | AttachmentItem['upload_status']
                      | undefined) ?? item.upload_status,
                  r2_status:
                    (event.after?.r2_status as string | null | undefined) ??
                    item.r2_status,
                }
              : item,
          );
          return {
            byCard: { ...s.byCard, [cardId]: { ...prev, items: next } },
          };
        }
        case 'deleted': {
          const next = prev.items.filter(
            (item) => item.id !== event.entity_id,
          );
          return {
            byCard: { ...s.byCard, [cardId]: { ...prev, items: next } },
          };
        }
        default:
          return s;
      }
    });
  }

  function reset() {
    set(INITIAL);
  }

  return {
    subscribe,
    load,
    upload,
    delete: deleteOne,
    applyRealtimeAttachmentEvent,
    reset,
  };
}

function upsertAttachment(
  list: AttachmentItem[],
  next: AttachmentItem,
): AttachmentItem[] {
  const idx = list.findIndex((a) => a.id === next.id);
  if (idx === -1) return [...list, next];
  const clone = list.slice();
  clone[idx] = next;
  return clone;
}

export const mediaStore = createMediaStore();
