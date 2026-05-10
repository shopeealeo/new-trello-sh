<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '../common/Button.svelte';
  import { LABEL_COLORS, getLabelStyle } from '$lib/constants/label-colors.js';
  import {
    listBoardLabels,
    createBoardLabel,
    updateLabel as apiUpdateLabel,
    deleteLabelApi,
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

  type Mode = 'list' | 'create' | 'edit';

  let mode = $state<Mode>('list');
  let boardLabels = $state<LabelRow[]>([]);
  let attachedIds = $state<Set<string>>(new Set());
  let loading = $state(true);
  let busy = $state(false);
  let searchQuery = $state('');

  // Create/edit form state
  let draftName = $state('');
  let draftColor = $state<string>('blue');
  let editingLabelId = $state<string | null>(null);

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

  function openCreate() {
    draftName = '';
    draftColor = 'blue';
    mode = 'create';
  }

  function openEdit(label: LabelRow) {
    editingLabelId = label.id;
    draftName = label.name;
    draftColor = label.color;
    mode = 'edit';
  }

  function backToList() {
    mode = 'list';
    editingLabelId = null;
    draftName = '';
  }

  async function handleCreate() {
    const trimmed = draftName.trim();
    if (!trimmed || busy) return;
    busy = true;
    try {
      const label = await createBoardLabel(boardId, {
        id: createMutationId(),
        name: trimmed,
        color: draftColor,
        workspace_id: workspaceId,
      });
      boardLabels = [...boardLabels, label];
      await attachLabel(cardId, label.id);
      attachedIds = new Set([...attachedIds, label.id]);
      backToList();
    } catch {
      // silent
    } finally {
      busy = false;
    }
  }

  async function handleSaveEdit() {
    if (!editingLabelId) return;
    const trimmed = draftName.trim();
    if (!trimmed || busy) return;
    busy = true;
    try {
      const updated = await apiUpdateLabel(editingLabelId, {
        name: trimmed,
        color: draftColor,
      });
      boardLabels = boardLabels.map((l) => (l.id === updated.id ? updated : l));
      backToList();
    } catch {
      // silent
    } finally {
      busy = false;
    }
  }

  async function handleDeleteLabel() {
    if (!editingLabelId || busy) return;
    busy = true;
    try {
      await deleteLabelApi(editingLabelId);
      boardLabels = boardLabels.filter((l) => l.id !== editingLabelId);
      attachedIds = new Set([...attachedIds].filter((id) => id !== editingLabelId));
      backToList();
    } catch {
      // silent
    } finally {
      busy = false;
    }
  }

  const filteredLabels = $derived(
    searchQuery.trim() === ''
      ? boardLabels
      : boardLabels.filter((l) =>
          l.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
        ),
  );
</script>

<div class="flex w-full flex-col gap-3">
  <!-- Header -->
  <div class="flex items-center justify-between">
    {#if mode === 'list'}
      <h4 class="text-sm font-medium text-slate-700">Label</h4>
    {:else}
      <button
        type="button"
        onclick={backToList}
        class="flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900"
        aria-label="Kembali"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 4l-6 6 6 6" />
        </svg>
        {mode === 'create' ? 'Buat label' : 'Ubah label'}
      </button>
    {/if}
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
  {:else if mode === 'list'}
    <!-- Search -->
    <input
      type="text"
      bind:value={searchQuery}
      placeholder="Cari label..."
      class="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
    />

    <!-- Label list: checkbox + full-width bar + edit pencil -->
    <div class="flex flex-col gap-1.5">
      {#each filteredLabels as label (label.id)}
        {@const style = getLabelStyle(label.color)}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => toggleLabel(label.id)}
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded border {attachedIds.has(label.id) ? 'border-brand-500 bg-brand-500' : 'border-slate-300 bg-white hover:border-brand-400'}"
            disabled={busy}
            aria-label={attachedIds.has(label.id) ? `Lepas ${label.name}` : `Pasang ${label.name}`}
          >
            {#if attachedIds.has(label.id)}
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3 w-3 text-white" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 10l4 4 8-8" />
              </svg>
            {/if}
          </button>
          <button
            type="button"
            onclick={() => toggleLabel(label.id)}
            disabled={busy}
            class="flex-1 truncate rounded-md px-3 py-1.5 text-left text-sm font-medium"
            style="background-color: {style.backgroundColor}; color: {style.color};"
            title={label.name}
          >
            {label.name}
          </button>
          <button
            type="button"
            onclick={() => openEdit(label)}
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Ubah label {label.name}"
            title="Ubah label"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 3l3 3-9 9H5v-3l9-9z" />
            </svg>
          </button>
        </div>
      {/each}
      {#if filteredLabels.length === 0}
        <p class="px-2 py-3 text-center text-xs text-slate-400">
          {searchQuery ? 'Tidak ada label yang cocok.' : 'Belum ada label di papan ini.'}
        </p>
      {/if}
    </div>

    <!-- Create button -->
    <button
      type="button"
      onclick={openCreate}
      class="flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
    >
      Buat label baru
    </button>
  {:else}
    <!-- Create/Edit form (in-place) -->
    {@const previewStyle = getLabelStyle(draftColor)}
    <div class="flex flex-col gap-3">
      <!-- Preview bar -->
      <div
        class="rounded-md px-4 py-3 text-sm font-medium"
        style="background-color: {previewStyle.backgroundColor}; color: {previewStyle.color};"
      >
        {draftName.trim() || 'Pratinjau nama label'}
      </div>

      <!-- Name input -->
      <div class="flex flex-col gap-1">
        <label for="label-name-input" class="text-xs font-medium text-slate-500">Nama</label>
        <input
          id="label-name-input"
          type="text"
          bind:value={draftName}
          placeholder="Nama label"
          maxlength={50}
          class="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (mode === 'create') void handleCreate();
              else void handleSaveEdit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              backToList();
            }
          }}
        />
      </div>

      <!-- Color picker -->
      <div class="flex flex-col gap-1.5">
        <span class="text-xs font-medium text-slate-500">Pilih warna</span>
        <div class="grid grid-cols-5 gap-1.5">
          {#each LABEL_COLORS as c (c.id)}
            <button
              type="button"
              onclick={() => (draftColor = c.id)}
              class="h-8 rounded-md transition-transform {draftColor === c.id ? 'ring-2 ring-brand-500 ring-offset-1 scale-105' : 'hover:scale-105'}"
              style="background-color: {c.swatch};"
              title={c.name}
              aria-label={c.name}
            ></button>
          {/each}
        </div>
      </div>

      <!-- Actions -->
      <div class="flex items-center justify-between gap-2">
        {#if mode === 'edit'}
          <Button size="sm" variant="danger" onclick={handleDeleteLabel} disabled={busy}>
            Hapus
          </Button>
        {:else}
          <span></span>
        {/if}
        <div class="flex items-center gap-2">
          <Button size="sm" variant="ghost" onclick={backToList} disabled={busy}>
            Batal
          </Button>
          <Button
            size="sm"
            variant="primary"
            onclick={mode === 'create' ? handleCreate : handleSaveEdit}
            disabled={busy || !draftName.trim()}
          >
            {mode === 'create' ? 'Buat' : 'Simpan'}
          </Button>
        </div>
      </div>
    </div>
  {/if}
</div>
