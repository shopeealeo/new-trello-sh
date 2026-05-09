<script lang="ts">
  import { onMount } from 'svelte';
  import Card from '../common/Card.svelte';
  import Tabs from '../common/Tabs.svelte';
  import Button from '../common/Button.svelte';
  import Badge from '../common/Badge.svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import ErrorState from '../common/ErrorState.svelte';
  import PermissionHint from '../common/PermissionHint.svelte';
  import EditWorkspaceModal from './EditWorkspaceModal.svelte';
  import WorkspaceMembersPanel from './WorkspaceMembersPanel.svelte';
  import WorkspaceInvitationsPanel from './WorkspaceInvitationsPanel.svelte';
  import WorkspaceDangerZone from './WorkspaceDangerZone.svelte';
  import {
    ACCESS_SCOPE_LABELS,
    WORKSPACE_ROLE_LABELS,
  } from '$lib/permissions/permission-labels.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import {
    permissionStore,
    permissionSnapshotStore,
  } from '$lib/stores/permission-store.js';
  import type { WorkspaceDetail } from '$lib/api/workspace-api.js';

  interface Props {
    workspaceId: string;
    onDeleted?: () => void;
  }

  let { workspaceId, onDeleted }: Props = $props();

  let detail = $state<WorkspaceDetail | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let editOpen = $state(false);
  let activeTab = $state<'general' | 'members' | 'invitations' | 'danger'>(
    'general',
  );

  const permissionCtx = $derived({ workspaceId });
  const permissionStoreSub = $derived(permissionSnapshotStore(permissionCtx));

  async function loadDetail() {
    loading = true;
    loadError = null;
    const result = await workspaceStore.loadWorkspaceDetail(workspaceId);
    if (result) detail = result;
    else loadError = workspaceStore.snapshot().loadError;
    loading = false;
  }

  onMount(() => {
    loadDetail();
    permissionStore.load(permissionCtx);
  });

  $effect(() => {
    const unsub = workspaceStore.subscribe((s) => {
      const d = s.detail[workspaceId];
      if (d) detail = d;
    });
    return () => unsub();
  });

  let permissions = $state<Record<string, boolean>>({});
  let isMaster = $state(false);

  $effect(() => {
    const unsub = permissionStoreSub.subscribe((snap) => {
      permissions = snap.permissions;
      isMaster = snap.is_master_account;
    });
    return () => unsub();
  });

  const canUpdate = $derived(permissions['workspace.update'] === true);
  const canInvite = $derived(permissions['workspace.invite_member'] === true);
  const canManageRoles = $derived(
    permissions['workspace.manage_roles'] === true,
  );
  const canRemove = $derived(permissions['workspace.remove_member'] === true);
  const canArchive = $derived(canUpdate);
  const canRestore = $derived(canUpdate);
  const canDelete = $derived(permissions['workspace.delete'] === true);

  const tabs = $derived([
    { id: 'general', label: 'Umum' },
    {
      id: 'members',
      label: 'Anggota',
      disabled: false,
    },
    {
      id: 'invitations',
      label: 'Undangan',
      disabled: !canInvite,
    },
    {
      id: 'danger',
      label: 'Bahaya',
      disabled: !(canArchive || canRestore || canDelete),
    },
  ]);
</script>

{#if loading}
  <LoadingState label="Memuat detail ruang kerja..." />
{:else if loadError || !detail}
  <ErrorState
    title="Gagal memuat ruang kerja"
    message={loadError ?? 'Ruang kerja tidak tersedia.'}
    onRetry={loadDetail}
  />
{:else}
  <div class="flex flex-col gap-6">
    <Tabs
      tabs={tabs}
      active={activeTab}
      onChange={(id) =>
        (activeTab = id as 'general' | 'members' | 'invitations' | 'danger')}
      ariaLabel="Pengaturan ruang kerja"
    />

    {#if activeTab === 'general'}
      <Card>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-lg font-semibold text-slate-900">{detail.name}</h2>
              {#if detail.archived_at}
                <Badge tone="warning">Diarsipkan</Badge>
              {/if}
              {#if detail.role}
                <Badge tone="brand">
                  {WORKSPACE_ROLE_LABELS[detail.role] ?? detail.role}
                </Badge>
              {/if}
              {#if detail.access_scope}
                <Badge tone="neutral">
                  {ACCESS_SCOPE_LABELS[detail.access_scope] ?? detail.access_scope}
                </Badge>
              {/if}
            </div>
            <p class="mt-2 text-sm text-slate-600">
              {detail.description ?? 'Belum ada deskripsi untuk ruang kerja ini.'}
            </p>
            <div class="mt-3 grid grid-cols-2 gap-3 text-xs text-slate-500 sm:grid-cols-3">
              <div>
                <p class="uppercase tracking-wide">Jumlah anggota</p>
                <p class="text-sm font-medium text-slate-800">
                  {detail.member_count ?? 0}
                </p>
              </div>
              <div>
                <p class="uppercase tracking-wide">Jumlah papan</p>
                <p class="text-sm font-medium text-slate-800">
                  {detail.board_count ?? 0}
                </p>
              </div>
              <div>
                <p class="uppercase tracking-wide">Revisi</p>
                <p class="text-sm font-medium text-slate-800">
                  #{detail.server_revision}
                </p>
              </div>
            </div>
          </div>
          {#if canUpdate}
            <Button variant="secondary" onclick={() => (editOpen = true)}>
              Ubah Ruang Kerja
            </Button>
          {/if}
        </div>
      </Card>

      {#if !canUpdate && !canInvite && !canManageRoles}
        <PermissionHint message="Anda tidak memiliki izin untuk mengelola pengaturan ruang kerja ini." />
      {/if}
    {:else if activeTab === 'members'}
      <WorkspaceMembersPanel
        {workspaceId}
        {canManageRoles}
        {canRemove}
        {canInvite}
      />
    {:else if activeTab === 'invitations'}
      {#if !canInvite}
        <PermissionHint message="Anda tidak memiliki izin untuk melihat undangan ruang kerja." />
      {:else}
        <WorkspaceInvitationsPanel {workspaceId} {canInvite} />
      {/if}
    {:else if activeTab === 'danger'}
      {#if !(canArchive || canRestore || canDelete)}
        <PermissionHint message="Anda tidak memiliki izin untuk mengarsipkan, memulihkan, atau menghapus ruang kerja." />
      {:else}
        <WorkspaceDangerZone
          workspace={detail}
          {canArchive}
          {canRestore}
          {canDelete}
          onDeleted={onDeleted}
        />
      {/if}
    {/if}
  </div>

  <EditWorkspaceModal
    open={editOpen}
    workspace={detail}
    onClose={() => (editOpen = false)}
    onSaved={() => loadDetail()}
  />
{/if}
