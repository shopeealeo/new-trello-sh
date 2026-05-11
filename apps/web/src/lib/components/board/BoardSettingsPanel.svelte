<script lang="ts">
  import { onMount } from 'svelte';
  import Card from '../common/Card.svelte';
  import Tabs from '../common/Tabs.svelte';
  import Button from '../common/Button.svelte';
  import Badge from '../common/Badge.svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import ErrorState from '../common/ErrorState.svelte';
  import PermissionHint from '../common/PermissionHint.svelte';
  import BoardVisibilityBadge from './BoardVisibilityBadge.svelte';
  import BoardMembersPanel from './BoardMembersPanel.svelte';
  import BoardInvitationsPanel from './BoardInvitationsPanel.svelte';
  import BoardDangerZone from './BoardDangerZone.svelte';
  import BoardAutomationPanel from './BoardAutomationPanel.svelte';
  import EditBoardModal from './EditBoardModal.svelte';
  import { BOARD_ROLE_LABELS } from '$lib/permissions/permission-labels.js';
  import type { BoardDetail } from '$lib/api/board-api.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import {
    permissionSnapshotStore,
    permissionStore,
  } from '$lib/stores/permission-store.js';

  interface Props {
    boardId: string;
    workspaceId: string;
    isMaster?: boolean;
    onDeleted?: () => void;
  }

  let { boardId, workspaceId, isMaster = false, onDeleted }: Props = $props();

  let detail = $state<BoardDetail | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let editOpen = $state(false);
  let activeTab = $state<'general' | 'members' | 'invitations' | 'automations' | 'danger'>(
    'general',
  );

  const permissionCtx = $derived({ workspaceId, boardId });
  const permissionSub = $derived(permissionSnapshotStore(permissionCtx));

  async function loadDetail() {
    loading = true;
    loadError = null;
    const result = await boardStore.loadBoardDetail(boardId);
    if (result) detail = result;
    loading = false;
  }

  onMount(() => {
    loadDetail();
    permissionStore.load(permissionCtx);
  });

  $effect(() => {
    const unsub = boardStore.subscribe((s) => {
      const d = s.detail[boardId];
      if (d) detail = d;
    });
    return () => unsub();
  });

  let permissions = $state<Record<string, boolean>>({});
  $effect(() => {
    const unsub = permissionSub.subscribe((snap) => {
      permissions = snap.permissions;
    });
    return () => unsub();
  });

  const canView = $derived(permissions['board.view'] === true);
  const canUpdate = $derived(permissions['board.update'] === true);
  const canInvite = $derived(permissions['board.invite_member'] === true);
  const canManageRoles = $derived(permissions['board.manage_roles'] === true);
  const canArchive = $derived(permissions['board.archive'] === true);
  const canRestore = $derived(permissions['board.restore'] === true);
  const canDelete = $derived(permissions['board.delete'] === true);

  const tabs = $derived([
    { id: 'general', label: 'Umum', disabled: !canView },
    { id: 'members', label: 'Anggota', disabled: !canView },
    { id: 'invitations', label: 'Undangan', disabled: !canInvite },
    { id: 'automations', label: 'Otomasi' },
    {
      id: 'danger',
      label: 'Bahaya',
      disabled: !(canArchive || canRestore || canDelete),
    },
  ]);
</script>

{#if loading}
  <LoadingState label="Memuat detail papan..." />
{:else if loadError || !detail}
  <ErrorState
    title="Gagal memuat papan"
    message={loadError ?? 'Papan tidak tersedia.'}
    onRetry={loadDetail}
  />
{:else}
  <div class="flex flex-col gap-6">
    <Tabs
      tabs={tabs}
      active={activeTab}
      onChange={(id) =>
        (activeTab = id as 'general' | 'members' | 'invitations' | 'automations' | 'danger')}
      ariaLabel="Pengaturan papan"
    />

    {#if activeTab === 'general'}
      <Card>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-lg font-semibold text-slate-900">{detail.name}</h2>
              <BoardVisibilityBadge visibility={detail.visibility} />
              {#if detail.archived_at}
                <Badge tone="warning">Diarsipkan</Badge>
              {/if}
              {#if detail.board_role}
                <Badge tone="brand">
                  {BOARD_ROLE_LABELS[detail.board_role] ?? detail.board_role}
                </Badge>
              {/if}
            </div>
            <p class="mt-2 text-sm text-slate-600">
              {detail.description ?? 'Belum ada deskripsi untuk papan ini.'}
            </p>
            <div class="mt-3 grid grid-cols-2 gap-3 text-xs text-slate-500 sm:grid-cols-4">
              <div>
                <p class="uppercase tracking-wide">Daftar</p>
                <p class="text-sm font-medium text-slate-800">{detail.list_count}</p>
              </div>
              <div>
                <p class="uppercase tracking-wide">Kartu</p>
                <p class="text-sm font-medium text-slate-800">{detail.card_count}</p>
              </div>
              <div>
                <p class="uppercase tracking-wide">Anggota</p>
                <p class="text-sm font-medium text-slate-800">{detail.member_count}</p>
              </div>
              <div>
                <p class="uppercase tracking-wide">Revisi</p>
                <p class="text-sm font-medium text-slate-800">#{detail.server_revision}</p>
              </div>
            </div>
          </div>
          {#if canUpdate}
            <Button variant="secondary" onclick={() => (editOpen = true)}>
              Ubah Papan
            </Button>
          {/if}
        </div>
      </Card>

      {#if !canUpdate && !canInvite && !canManageRoles}
        <PermissionHint message="Anda tidak memiliki izin untuk mengelola pengaturan papan ini." />
      {/if}
    {:else if activeTab === 'members'}
      <BoardMembersPanel
        {boardId}
        {canInvite}
        canManageRoles={canManageRoles}
      />
    {:else if activeTab === 'invitations'}
      {#if !canInvite}
        <PermissionHint message="Anda tidak memiliki izin untuk melihat undangan papan." />
      {:else}
        <BoardInvitationsPanel {boardId} {canInvite} />
      {/if}
    {:else if activeTab === 'automations'}
      <BoardAutomationPanel boardId={boardId} isMaster={isMaster} />
    {:else if activeTab === 'danger'}
      {#if !(canArchive || canRestore || canDelete)}
        <PermissionHint message="Anda tidak memiliki izin untuk mengelola bagian bahaya papan." />
      {:else}
        <BoardDangerZone
          board={detail}
          {canArchive}
          {canRestore}
          {canDelete}
          onDeleted={onDeleted}
        />
      {/if}
    {/if}
  </div>

  <EditBoardModal
    open={editOpen}
    board={detail}
    onClose={() => (editOpen = false)}
    onSaved={() => loadDetail()}
  />
{/if}
