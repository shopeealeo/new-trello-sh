<script lang="ts">
  import Button from '../common/Button.svelte';
  import TextArea from '../common/TextArea.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import CommentActionsMenu from './CommentActionsMenu.svelte';
  import type { CommentRow } from '$lib/api/comment-api.js';

  interface Props {
    comment: CommentRow;
    currentUserId: string;
    canModerate: boolean;
    onSave: (commentId: string, body: string, expectedRevision: number) => Promise<void>;
    onDelete: (commentId: string, expectedRevision: number) => Promise<void>;
  }

  let { comment, currentUserId, canModerate, onSave, onDelete }: Props = $props();

  let editing = $state(false);
  let draft = $state('');
  let saving = $state(false);
  let confirmingDelete = $state(false);
  let deleteBusy = $state(false);

  const isOwner = $derived(comment.created_by === currentUserId);
  const canEdit = $derived(isOwner || canModerate);
  const canRemove = $derived(isOwner || canModerate);

  function startEdit() {
    draft = comment.body;
    editing = true;
  }

  async function submitEdit() {
    const trimmed = draft.trim();
    if (trimmed.length === 0 || trimmed === comment.body) {
      editing = false;
      return;
    }
    saving = true;
    try {
      await onSave(comment.id, trimmed, comment.server_revision);
      editing = false;
    } finally {
      saving = false;
    }
  }

  function cancelEdit() {
    editing = false;
  }

  async function handleDelete() {
    deleteBusy = true;
    try {
      await onDelete(comment.id, comment.server_revision);
      confirmingDelete = false;
    } finally {
      deleteBusy = false;
    }
  }

  function formatTime(ms: number): string {
    return new Date(ms).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function initials(name: string | null, id: string): string {
    const src = name ?? id;
    return src.trim().slice(0, 2).toUpperCase() || '??';
  }
</script>

<article class="flex items-start gap-3 rounded-lg bg-white p-3 ring-1 ring-slate-200">
  {#if comment.author_photo_url}
    <img
      src={comment.author_photo_url}
      alt=""
      referrerpolicy="no-referrer"
      class="h-8 w-8 shrink-0 rounded-full object-cover"
    />
  {:else}
    <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
      {initials(comment.author_display_name, comment.created_by)}
    </span>
  {/if}
  <div class="min-w-0 flex-1">
    <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <span class="font-medium text-slate-800">
        {comment.author_display_name ?? 'Pengguna'}
      </span>
      <span>•</span>
      <span>{formatTime(comment.created_at)}</span>
      {#if comment.updated_at > comment.created_at}
        <span class="italic">(diperbarui)</span>
      {/if}
    </div>

    {#if editing}
      <div class="mt-2 flex flex-col gap-2">
        <TextArea bind:value={draft} rows={3} maxlength={5000} ariaLabel="Ubah komentar" />
        <div class="flex items-center gap-2">
          <Button variant="primary" size="sm" onclick={submitEdit} disabled={saving}>
            {saving ? 'Memproses...' : 'Simpan'}
          </Button>
          <Button variant="ghost" size="sm" onclick={cancelEdit} disabled={saving}>
            Batalkan
          </Button>
        </div>
      </div>
    {:else}
      <p class="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800">
        {comment.body}
      </p>
    {/if}
  </div>
  {#if !editing && (canEdit || canRemove)}
    <CommentActionsMenu
      canEdit={canEdit}
      canDelete={canRemove}
      onEdit={startEdit}
      onDelete={() => (confirmingDelete = true)}
    />
  {/if}
</article>

<ConfirmDialog
  open={confirmingDelete}
  danger
  title="Hapus komentar ini?"
  message="Komentar yang dihapus tidak dapat dipulihkan dari antarmuka ini."
  confirmLabel="Hapus"
  busy={deleteBusy}
  onCancel={() => (deleteBusy ? undefined : (confirmingDelete = false))}
  onConfirm={handleDelete}
/>
