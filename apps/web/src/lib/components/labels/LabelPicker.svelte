<script lang="ts">
  import { onMount } from 'svelte';
  import LabelBadge from './LabelBadge.svelte';
  import Button from '../common/Button.svelte';
  import { LABEL_COLORS, type LabelColor } from '$lib/constants/label-colors.js';
  import {
    listBoardLabels,
    createBoardLabel,
    attachLabel,
    detachLabel,
    listCardLabels,
    type LabelRow,
  } from '$lib/api/label-api.js';
  import { createMutationId } from '$lib/api/client.js';

  interface Props {
    boardId: string;
    workspaceId: string;
    cardId: string;
    onClose: () => void;
  }
  let { boardId, workspaceId, cardId, onClose }: Props = $props();

  let boardLabels = $state<LabelRow[]>([]);
  let attachedIds = $state<Set<string>>(new Set());
  let loading = $state(true);
  let creating = $state(false);
  let newName = $state('');
  let newColor = $state<string>('blue');
  let busy = $state(false);

  onMount(() => {
    void loadLabels();
  });

  async function loadLabels() {
    loading = true;
    try {
      const [all, attached] = await Promise.all([
        listBoardLabels(boardId),
        listCardLabels(cardId),
      ]);
      boardLabels = all;
      attachedIds = new Set(attached.map((l) => l.id));
    } catch {
      // silent
    } finally {
      loading = false;
    }
  }

  async function toggleLabel(labelId: string) {
    if (busy) return;
    busy = true;
    try {
      if (attachedIds.has(labelId)) {
        await detachLabel(cardId, labelId);
        attachedIds = new Set([...attachedIds].filter((id) => id !== labelId));
      } else {
        await attachLabel(cardId, labelId);
        attachedIds = new Set([...attachedIds, labelId]);
      }
    } catch {
      // silent
    } finally {
      busy = false;
    }
  }

  async function handleCreate() {
    const trimmed = newName.trim();
    if (!trimmed || busy) return;
    busy = true;
    try {
      const label = await createBoardLabel(boardId, {
        id: createMutationId(),
        name: trimmed,
        color: newColor,
        workspace_id: workspaceId,
      });
      boardLabels = [...boardLabels, label];
      // Auto-attach to current card
      await attachLabel(cardId, label.id);
      attachedIds = new Set([...attachedIds, label.id]);
      newName = '';
      creating = false;
    } catch {
      // silent
    } finally {
      busy = false;
    }
  }
</script>

<div class="flex flex-col gap-3">
  <div class="flex items-center justify-between">
    <h4 class="text-sm font-medium text-slate-700">Label</h4>
    <button
      type="button"
      onclick={onClose}
      class="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      aria-label="Tutup"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <path d="M5 5l10 10M15 5l-10 10" />
      </svg>
    </button>
  </div>

  {#if loading}
    <p class="text-xs text-slate-400">Memuat label...</p>
  {:else}
    <!-- Label list with toggle -->
    <div class="flex flex-col gap-1">
      {#each boardLabels as label (label.id)}
        <button
          type="button"
          onclick={() => toggleLabel(label.id)}
          class="flex items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate-50"
          disabled={busy}
        >
          <span
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded border {attachedIds.has(label.id) ? 'border-brand-500 bg-brand-500' : 'border-slate-300 bg-white'}"
          >
            {#if attachedIds.has(label.id)}
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3 w-3 text-white" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 10l4 4 8-8" />
              </svg>
            {/if}
          </span>
          <LabelBadge name={label.name} color={label.color} />
        </button>
      {/each}
      {#if boardLabels.length === 0}
        <p class="px-2 py-2 text-xs text-slate-400">Belum ada label di papan ini.</p>
      {/if}
    </div>

    <!-- Create new label -->
    {#if creating}
      <div class="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <input
          type="text"
          bind:value={newName}
          placeholder="Nama label"
          maxlength={50}
          class="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleCreate();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              creating = false;
              newName = '';
            }
          }}
        />
        <div class="flex flex-wrap gap-1.5">
          {#each LABEL_COLORS as c (c.id)}
            <button
              type="button"
              onclick={() => (newColor = c.id)}
              class="h-6 w-6 rounded-full ring-offset-1 transition-all {newColor === c.id ? 'ring-2 ring-brand-500 scale-110' : 'hover:scale-105'}"
              style="background-color: {c.bg}; border: 2px solid {c.text}40;"
              title={c.name}
              aria-label={c.name}
            ></button>
          {/each}
        </div>
        <div class="flex items-center gap-2">
          <Button size="sm" variant="primary" onclick={handleCreate} disabled={busy || !newName.trim()}>
            Buat
          </Button>
          <Button size="sm" variant="ghost" onclick={() => (creating = false)}>
            Batal
          </Button>
        </div>
      </div>
    {:else}
      <button
        type="button"
        onclick={() => (creating = true)}
        class="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-700"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
          <path d="M10 4v12M4 10h12" />
        </svg>
        Buat label baru
      </button>
    {/if}
  {/if}
</div>
