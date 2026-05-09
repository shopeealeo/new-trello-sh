<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import CommentItem from './CommentItem.svelte';
  import CommentComposer from './CommentComposer.svelte';
  import PermissionHint from '../common/PermissionHint.svelte';
  import { commentStore, type CommentStoreState } from '$lib/stores/comment-store.js';

  interface Props {
    cardId: string;
    currentUserId: string;
  }
  let { cardId, currentUserId }: Props = $props();

  let state = $state<CommentStoreState>({ byCard: {} });
  let unsub: (() => void) | null = null;

  onMount(() => {
    unsub = commentStore.subscribe((v) => {
      state = v;
    });
    void commentStore.loadComments(cardId);
  });
  onDestroy(() => {
    unsub?.();
  });

  $effect(() => {
    void commentStore.loadComments(cardId);
  });

  const cardState = $derived(state.byCard[cardId]);
  const comments = $derived(cardState?.comments ?? []);
  const loading = $derived(cardState?.loading ?? false);
  const error = $derived(cardState?.error ?? null);
  const canComment = $derived(cardState?.canComment ?? false);
  const canModerate = $derived(cardState?.canModerate ?? false);

  async function handleCreate(body: string) {
    await commentStore.createComment(cardId, body);
  }

  async function handleUpdate(
    commentId: string,
    body: string,
    expectedRevision: number,
  ) {
    await commentStore.updateComment(cardId, commentId, body, expectedRevision);
  }

  async function handleDelete(commentId: string, expectedRevision: number) {
    await commentStore.deleteComment(cardId, commentId, expectedRevision);
  }
</script>

<section aria-label="Komentar kartu" class="flex flex-col gap-3">
  <header>
    <h3 class="text-sm font-semibold text-slate-900">Komentar</h3>
    <p class="text-xs text-slate-500">Komentar hanya berupa teks pada tahap ini.</p>
  </header>

  {#if loading && comments.length === 0}
    <LoadingState label="Memuat komentar..." />
  {:else if error}
    <p role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
      {error}
    </p>
  {:else if comments.length === 0}
    <p class="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Belum ada komentar.</p>
  {:else}
    <div class="flex flex-col gap-2">
      {#each comments as comment (comment.id)}
        <CommentItem
          comment={comment}
          currentUserId={currentUserId}
          canModerate={canModerate}
          onSave={handleUpdate}
          onDelete={handleDelete}
        />
      {/each}
    </div>
  {/if}

  {#if canComment}
    <CommentComposer onSubmit={handleCreate} />
  {:else}
    <PermissionHint message="Anda tidak memiliki izin untuk mengirim komentar di kartu ini." />
  {/if}
</section>
