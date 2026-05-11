<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '../common/Button.svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import { toastStore } from '$lib/stores/toast-store.js';
  import {
    listBoardAutomations,
    createBoardAutomation,
    toggleBoardAutomation,
    deleteBoardAutomation,
    type AutomationView,
    type AutomationTriggerType,
    type AutomationActionType,
  } from '$lib/api/automation-api.js';
  import type { KanbanListWithCards } from '$lib/api/board-api.js';
  import { kanbanStore } from '$lib/stores/kanban-store.js';

  interface Props {
    boardId: string;
    isMaster: boolean;
  }

  let { boardId, isMaster }: Props = $props();

  let automations = $state<AutomationView[]>([]);
  let loading = $state(true);
  let creating = $state(false);
  let busyIds = $state(new Set<string>());

  // Form state
  let showForm = $state(false);
  let formName = $state('');
  let formTriggerType = $state<AutomationTriggerType>('card.moved_to_list');
  let formTriggerListId = $state('');
  let formTriggerLabelId = $state('');
  let formActionType = $state<AutomationActionType>('move_card_to_list');
  let formActionListId = $state('');
  let formActionBoardId = $state('');
  let formActionBoardListId = $state('');
  let formActionLabelId = $state('');

  // Board lists from kanban store
  let boardLists = $state<KanbanListWithCards[]>([]);
  const unsubKanban = kanbanStore.subscribe((s) => {
    boardLists = s.snapshot?.lists ?? [];
  });

  import { onDestroy } from 'svelte';
  onDestroy(() => unsubKanban());

  onMount(() => void loadAutomations());

  async function loadAutomations() {
    loading = true;
    try {
      const res = await listBoardAutomations(boardId);
      automations = res.automations;
    } catch {
      toastStore.error('Gagal memuat otomasi.');
    } finally {
      loading = false;
    }
  }

  async function handleCreate() {
    if (!formName.trim()) {
      toastStore.error('Nama otomasi wajib diisi.');
      return;
    }

    let triggerConfig: Record<string, unknown> = {};
    if (formTriggerType === 'card.moved_to_list' || formTriggerType === 'card.created_in_list') {
      if (!formTriggerListId) { toastStore.error('Pilih daftar pemicu.'); return; }
      const list = boardLists.find((l) => l.id === formTriggerListId);
      triggerConfig = { list_id: formTriggerListId, list_name: list?.name ?? '' };
    } else if (formTriggerType === 'label.added_to_card') {
      if (!formTriggerLabelId) { toastStore.error('Pilih label pemicu.'); return; }
      triggerConfig = { label_id: formTriggerLabelId };
    }

    let actionConfig: Record<string, unknown> = {};
    if (formActionType === 'move_card_to_list') {
      if (!formActionListId) { toastStore.error('Pilih daftar tujuan.'); return; }
      const list = boardLists.find((l) => l.id === formActionListId);
      actionConfig = { target_list_id: formActionListId, target_list_name: list?.name ?? '' };
    } else if (formActionType === 'move_card_to_board') {
      if (!formActionBoardId || !formActionBoardListId) { toastStore.error('Pilih papan dan daftar tujuan.'); return; }
      actionConfig = { target_board_id: formActionBoardId, target_list_id: formActionBoardListId };
    } else if (formActionType === 'add_label') {
      if (!formActionLabelId) { toastStore.error('Pilih label yang ditambahkan.'); return; }
      actionConfig = { label_id: formActionLabelId };
    }

    creating = true;
    try {
      await createBoardAutomation(boardId, {
        name: formName.trim(),
        trigger_type: formTriggerType,
        trigger_config: triggerConfig,
        action_type: formActionType,
        action_config: actionConfig,
      });
      toastStore.success('Otomasi berhasil dibuat.');
      showForm = false;
      resetForm();
      await loadAutomations();
    } catch {
      toastStore.error('Gagal membuat otomasi.');
    } finally {
      creating = false;
    }
  }

  function resetForm() {
    formName = '';
    formTriggerType = 'card.moved_to_list';
    formTriggerListId = '';
    formTriggerLabelId = '';
    formActionType = 'move_card_to_list';
    formActionListId = '';
    formActionBoardId = '';
    formActionBoardListId = '';
    formActionLabelId = '';
  }

  async function handleToggle(auto: AutomationView) {
    busyIds = new Set([...busyIds, auto.id]);
    try {
      await toggleBoardAutomation(auto.id, !auto.enabled);
      automations = automations.map((a) => a.id === auto.id ? { ...a, enabled: !a.enabled } : a);
    } catch {
      toastStore.error('Gagal mengubah status otomasi.');
    } finally {
      busyIds = new Set([...busyIds].filter((id) => id !== auto.id));
    }
  }

  async function handleDelete(auto: AutomationView) {
    busyIds = new Set([...busyIds, auto.id]);
    try {
      await deleteBoardAutomation(auto.id);
      automations = automations.filter((a) => a.id !== auto.id);
      toastStore.success('Otomasi berhasil dihapus.');
    } catch {
      toastStore.error('Gagal menghapus otomasi.');
    } finally {
      busyIds = new Set([...busyIds].filter((id) => id !== auto.id));
    }
  }

  const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
    'card.moved_to_list': 'Kartu dipindah ke daftar',
    'card.created_in_list': 'Kartu dibuat di daftar',
    'label.added_to_card': 'Label ditambahkan ke kartu',
  };

  const ACTION_LABELS: Record<AutomationActionType, string> = {
    'move_card_to_list': 'Pindah kartu ke daftar',
    'move_card_to_board': 'Pindah kartu ke papan lain',
    'add_label': 'Tambah label ke kartu',
    'archive_card': 'Arsipkan kartu',
  };

  function describeTrigger(auto: AutomationView): string {
    try {
      const config = JSON.parse(auto.trigger_config) as Record<string, string>;
      const label = TRIGGER_LABELS[auto.trigger_type] ?? auto.trigger_type;
      const detail = config.list_name || config.label_name || '';
      return detail ? `${label} "${detail}"` : label;
    } catch { return auto.trigger_type; }
  }

  function describeAction(auto: AutomationView): string {
    try {
      const config = JSON.parse(auto.action_config) as Record<string, string>;
      const label = ACTION_LABELS[auto.action_type] ?? auto.action_type;
      const detail = config.target_list_name || config.target_board_name || config.label_name || '';
      return detail ? `${label} "${detail}"` : label;
    } catch { return auto.action_type; }
  }
</script>

<div class="flex flex-col gap-4">
  <div class="flex items-center justify-between">
    <h3 class="text-sm font-semibold text-slate-800">⚡ Otomasi</h3>
    {#if isMaster && !showForm}
      <Button size="sm" variant="primary" onclick={() => (showForm = true)}>
        Buat Otomasi
      </Button>
    {/if}
  </div>

  {#if !isMaster}
    <p class="text-xs text-slate-500 italic">Hanya Akun Master yang dapat mengelola otomasi.</p>
  {/if}

  {#if loading}
    <LoadingState label="Memuat otomasi..." />
  {:else}
    <!-- Create form -->
    {#if showForm && isMaster}
      <div class="rounded-lg border border-brand-200 bg-brand-50/50 p-4">
        <h4 class="mb-3 text-sm font-medium text-slate-700">Buat Otomasi Baru</h4>
        <div class="flex flex-col gap-3">
          <input
            type="text"
            bind:value={formName}
            placeholder="Nama otomasi"
            class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />

          <!-- Trigger -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs font-medium text-slate-600">Ketika (Pemicu)</label>
            <select bind:value={formTriggerType} class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100">
              <option value="card.moved_to_list">Kartu dipindah ke daftar</option>
              <option value="card.created_in_list">Kartu dibuat di daftar</option>
              <option value="label.added_to_card">Label ditambahkan ke kartu</option>
            </select>
            {#if formTriggerType === 'card.moved_to_list' || formTriggerType === 'card.created_in_list'}
              <select bind:value={formTriggerListId} class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100">
                <option value="">Pilih daftar...</option>
                {#each boardLists as list (list.id)}
                  <option value={list.id}>{list.name}</option>
                {/each}
              </select>
            {/if}
            {#if formTriggerType === 'label.added_to_card'}
              <input
                type="text"
                bind:value={formTriggerLabelId}
                placeholder="ID Label (dari pengaturan label)"
                class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
              />
            {/if}
          </div>

          <!-- Action -->
          <div class="flex flex-col gap-1.5">
            <label class="text-xs font-medium text-slate-600">Maka (Aksi)</label>
            <select bind:value={formActionType} class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100">
              <option value="move_card_to_list">Pindah kartu ke daftar</option>
              <option value="move_card_to_board">Pindah kartu ke papan lain</option>
              <option value="add_label">Tambah label ke kartu</option>
              <option value="archive_card">Arsipkan kartu</option>
            </select>
            {#if formActionType === 'move_card_to_list'}
              <select bind:value={formActionListId} class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100">
                <option value="">Pilih daftar tujuan...</option>
                {#each boardLists as list (list.id)}
                  <option value={list.id}>{list.name}</option>
                {/each}
              </select>
            {/if}
            {#if formActionType === 'move_card_to_board'}
              <input type="text" bind:value={formActionBoardId} placeholder="ID Papan tujuan" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100" />
              <input type="text" bind:value={formActionBoardListId} placeholder="ID Daftar tujuan di papan tersebut" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100" />
            {/if}
            {#if formActionType === 'add_label'}
              <input type="text" bind:value={formActionLabelId} placeholder="ID Label yang ditambahkan" class="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100" />
            {/if}
          </div>

          <div class="flex gap-2">
            <Button size="sm" variant="primary" onclick={handleCreate} disabled={creating}>
              {creating ? 'Menyimpan...' : 'Simpan'}
            </Button>
            <Button size="sm" variant="secondary" onclick={() => { showForm = false; resetForm(); }}>
              Batal
            </Button>
          </div>
        </div>
      </div>
    {/if}

    <!-- List automations -->
    {#if automations.length === 0 && !showForm}
      <div class="rounded-lg border border-dashed border-slate-200 py-8 text-center">
        <p class="text-sm text-slate-500">Belum ada otomasi di papan ini.</p>
        {#if isMaster}
          <p class="mt-1 text-xs text-slate-400">Klik "Buat Otomasi" untuk memulai.</p>
        {/if}
      </div>
    {:else}
      <div class="flex flex-col gap-2">
        {#each automations as auto (auto.id)}
          {@const busy = busyIds.has(auto.id)}
          <div class="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm {auto.enabled ? '' : 'opacity-60'}">
            <!-- Toggle -->
            <button
              type="button"
              onclick={() => handleToggle(auto)}
              disabled={busy || !isMaster}
              class="relative h-5 w-9 shrink-0 rounded-full transition-colors {auto.enabled ? 'bg-brand-500' : 'bg-slate-300'} disabled:cursor-not-allowed"
              aria-label={auto.enabled ? 'Nonaktifkan otomasi' : 'Aktifkan otomasi'}
            >
              <span class="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform {auto.enabled ? 'left-[18px]' : 'left-0.5'}"></span>
            </button>

            <!-- Info -->
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-slate-800">{auto.name}</p>
              <p class="mt-0.5 truncate text-xs text-slate-500">
                {describeTrigger(auto)} → {describeAction(auto)}
              </p>
            </div>

            <!-- Delete -->
            {#if isMaster}
              <button
                type="button"
                onclick={() => handleDelete(auto)}
                disabled={busy}
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                aria-label="Hapus otomasi"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 6h14M8 6V4h4v2M5 6v10a1 1 0 001 1h8a1 1 0 001-1V6" />
                </svg>
              </button>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</div>
