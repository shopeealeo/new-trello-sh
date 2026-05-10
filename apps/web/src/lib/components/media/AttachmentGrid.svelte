<script lang="ts">
  import AttachmentItemView from './AttachmentItem.svelte';
  import type { AttachmentItem, CardAttachmentsResponse } from '$lib/api/media-api.js';

  interface Props {
    attachments: AttachmentItem[];
    canModerate: boolean;
    currentUserId: string | null;
    coverAttachmentId?: string | null;
    onOpen: (attachment: AttachmentItem) => void;
    onCopyLink: (attachment: AttachmentItem) => void;
    onDelete: (attachment: AttachmentItem) => void;
    onSetAsCover?: (attachment: AttachmentItem) => void;
  }
  let {
    attachments,
    canModerate,
    currentUserId,
    coverAttachmentId = null,
    onOpen,
    onCopyLink,
    onDelete,
    onSetAsCover,
  }: Props = $props();

  // We only expose unused type to keep barrel cohesion.
  void ({} as CardAttachmentsResponse | undefined);

  function canDeleteAttachment(attachment: AttachmentItem): boolean {
    if (canModerate) return true;
    if (!currentUserId) return false;
    return attachment.uploaded_by === currentUserId;
  }
</script>

<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
  {#each attachments as attachment (attachment.id)}
    <AttachmentItemView
      {attachment}
      canDelete={canDeleteAttachment(attachment)}
      isCover={coverAttachmentId === attachment.id}
      {onOpen}
      {onCopyLink}
      {onDelete}
      {onSetAsCover}
    />
  {/each}
</div>
