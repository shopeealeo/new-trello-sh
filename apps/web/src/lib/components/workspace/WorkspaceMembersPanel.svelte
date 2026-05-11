<script lang="ts">
  import { onMount } from 'svelte';
  import Table from '../common/Table.svelte';
  import Badge from '../common/Badge.svelte';
  import Button from '../common/Button.svelte';
  import DropdownMenu from '../common/DropdownMenu.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import PermissionHint from '../common/PermissionHint.svelte';
  import WorkspaceMemberRoleSelect from './WorkspaceMemberRoleSelect.svelte';
  import WorkspaceAccessScopeSelect from './WorkspaceAccessScopeSelect.svelte';
  import InviteWorkspaceMemberModal from './InviteWorkspaceMemberModal.svelte';
  import {
    WORKSPACE_ROLE_LABELS,
    ACCESS_SCOPE_LABELS,
    MEMBER_STATUS_LABELS,
  } from '$lib/permissions/permission-labels.js';
  import type { WorkspaceMember } from '$lib/api/workspace-api.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    workspaceId: string;
    canManageRoles: boolean;
    canRemove: boolean;
    canInvite: boolean;
  }

  let { workspaceId, canManageRoles, canRemove, canInvite }: Props = $props();

  let members = $state<WorkspaceMember[]>([]);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let inviteOpen = $state(false);

  // Role edit
  let editingMember = $state<WorkspaceMember | null>(null);
  let editRole = $state<WorkspaceMember['role']>('member');
  let editScope = $state<WorkspaceMember['access_scope']>('full_workspace');
  let editBusy = $state(false);
  let editError = $state<string | null>(null);

  // Remove
  let removingMember = $state<WorkspaceMember | null>(null);
  let removeBusy = $state(false);

  async function load() {
    loading = true;
    loadError = null;
    try {
      const result = await workspaceStore.loadWorkspaceMembers(workspaceId);
      if (result) members = result;
    } catch (err) {
      loadError =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memuat daftar anggota.';
    } finally {
      loading = false;
    }
  }

  onMount(load);

  $effect(() => {
    // Sinkron saat store berubah.
    const unsub = workspaceStore.subscribe((s) => {
      const list = s.members[workspaceId];
      if (list) members = list;
    });
    return () => unsub();
  });

  function openEdit(member: WorkspaceMember) {
    editingMember = member;
    editRole = member.role;
    editScope = member.access_scope;
    editError = null;
  }

  function closeEdit() {
    if (editBusy) return;
    editingMember = null;
  }

  async function submitEdit() {
    if (!editingMember) return;
    editError = null;
    editBusy = true;
    try {
      await workspaceStore.updateWorkspaceMember(
        workspaceId,
        editingMember.user_id,
        {
          role: editRole,
          access_scope:
            editRole === 'limited_guest'
              ? 'assigned_boards_only'
              : editScope,
        },
      );
      toastStore.success('Anggota berhasil diperbarui.');
      editingMember = null;
    } catch (err) {
      editError =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memperbarui anggota. Silakan coba lagi.';
    } finally {
      editBusy = false;
    }
  }

  async function confirmRemove() {
    if (!removingMember) return;
    removeBusy = true;
    try {
      await workspaceStore.removeWorkspaceMember(
        workspaceId,
        removingMember.user_id,
      );
      toastStore.success('Anggota berhasil dihapus dari ruang kerja.');
      removingMember = null;
    } catch (err) {
      toastStore.error(
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal menghapus anggota.',
      );
    } finally {
      removeBusy = false;
    }
  }

  function buildMenu(member: WorkspaceMember) {
    const items: {
      id: string;
      label: string;
      onSelect: () => void;
      disabled?: boolean;
      danger?: boolean;
    }[] = [];
    if (canManageRoles) {
      items.push({
        id: `edit-${member.user_id}`,
        label: 'Ubah peran',
        onSelect: () => openEdit(member),
      });
    }
    if (canRemove) {
      items.push({
        id: `remove-${member.user_id}`,
        label: 'Hapus anggota',
        onSelect: () => (removingMember = member),
        danger: true,
        disabled: member.role === 'owner',
      });
    }
    return items;
  }
</script>

<section class="flex flex-col gap-4">
  <header class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h3 class="text-base font-semibold text-stone-900">Anggota</h3>
      <p class="text-sm text-stone-500">
        Kelola peran dan cakupan akses anggota ruang kerja.
      </p>
    </div>
    {#if canInvite}
      <Button variant="primary" onclick={() => (inviteOpen = true)}>
        Undang Anggota
      </Button>
    {/if}
  </header>

  {#if loadError}
    <p role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
      {loadError}
    </p>
  {/if}

  {#if loading}
    <LoadingState label="Memuat anggota..." />
  {:else if !canManageRoles && !canRemove && !canInvite && members.length === 0}
    <PermissionHint message="Anda tidak memiliki izin untuk melihat daftar anggota ruang kerja." />
  {:else}
    <Table
      headers={['Anggota', 'Peran', 'Cakupan Akses', 'Status', 'Aksi']}
      empty="Belum ada anggota."
      isEmpty={members.length === 0}
    >
      <!-- desktop rows -->
      {#each members as member (member.id)}
        <tr class="hidden md:table-row">
          <td class="px-4 py-3 align-top">
            <div class="flex items-center gap-3">
              {#if member.photo_url}
                <img
                  src={member.photo_url}
                  alt=""
                  referrerpolicy="no-referrer"
                  class="h-8 w-8 rounded-full object-cover"
                />
              {:else}
                <span class="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
                  {(member.display_name ?? member.email).slice(0, 1).toUpperCase()}
                </span>
              {/if}
              <div class="min-w-0">
                <p class="truncate text-sm font-medium text-stone-900">
                  {member.display_name ?? member.email}
                </p>
                <p class="truncate text-xs text-stone-500">{member.email}</p>
              </div>
            </div>
          </td>
          <td class="px-4 py-3 align-top">
            <Badge tone={member.role === 'owner' ? 'brand' : 'neutral'}>
              {WORKSPACE_ROLE_LABELS[member.role] ?? member.role}
            </Badge>
          </td>
          <td class="px-4 py-3 align-top text-sm text-stone-600">
            {ACCESS_SCOPE_LABELS[member.access_scope] ?? member.access_scope}
          </td>
          <td class="px-4 py-3 align-top">
            <Badge
              tone={member.status === 'active'
                ? 'success'
                : member.status === 'suspended'
                  ? 'warning'
                  : 'neutral'}
            >
              {MEMBER_STATUS_LABELS[member.status] ?? member.status}
            </Badge>
          </td>
          <td class="px-4 py-3 align-top text-right">
            {#if buildMenu(member).length > 0}
              <DropdownMenu items={buildMenu(member)} ariaLabel="Aksi anggota" />
            {/if}
          </td>
        </tr>
      {/each}
      <!-- mobile cards -->
      {#each members as member (`m-${member.id}`)}
        <div class="flex flex-col gap-2 p-4 md:hidden">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-stone-900">
                {member.display_name ?? member.email}
              </p>
              <p class="truncate text-xs text-stone-500">{member.email}</p>
            </div>
            {#if buildMenu(member).length > 0}
              <DropdownMenu items={buildMenu(member)} ariaLabel="Aksi anggota" />
            {/if}
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <Badge tone={member.role === 'owner' ? 'brand' : 'neutral'}>
              {WORKSPACE_ROLE_LABELS[member.role] ?? member.role}
            </Badge>
            <Badge tone="neutral">
              {ACCESS_SCOPE_LABELS[member.access_scope] ?? member.access_scope}
            </Badge>
            <Badge
              tone={member.status === 'active' ? 'success' : 'warning'}
            >
              {MEMBER_STATUS_LABELS[member.status] ?? member.status}
            </Badge>
          </div>
        </div>
      {/each}
    </Table>
  {/if}
</section>

<!-- Edit member modal -->
<Modal
  open={editingMember !== null}
  title="Ubah Peran Anggota"
  size="md"
  onClose={closeEdit}
>
  {#if editingMember}
    <div class="flex flex-col gap-4">
      <div class="rounded-lg bg-stone-50 px-3 py-2 text-sm">
        <p class="font-medium text-stone-900">
          {editingMember.display_name ?? editingMember.email}
        </p>
        <p class="text-xs text-stone-500">{editingMember.email}</p>
      </div>

      <FormField label="Peran">
        <WorkspaceMemberRoleSelect
          includeOwner={editingMember.role === 'owner'}
          bind:value={editRole}
          onChange={(v) => (editRole = v as WorkspaceMember['role'])}
        />
      </FormField>

      <FormField
        label="Cakupan akses"
        hint={editRole === 'limited_guest'
          ? 'Tamu Terbatas terkunci ke "Hanya Papan yang Diberikan".'
          : undefined}
      >
        <WorkspaceAccessScopeSelect
          bind:value={editScope}
          onChange={(v) =>
            (editScope = v as WorkspaceMember['access_scope'])}
          lockedToAssignedOnly={editRole === 'limited_guest'}
        />
      </FormField>

      {#if editError}
        <p role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
          {editError}
        </p>
      {/if}
    </div>
  {/if}

  {#snippet footer()}
    <Button variant="secondary" onclick={closeEdit} disabled={editBusy}>
      Batalkan
    </Button>
    <Button variant="primary" onclick={submitEdit} disabled={editBusy}>
      {editBusy ? 'Memproses...' : 'Simpan perubahan'}
    </Button>
  {/snippet}
</Modal>

<ConfirmDialog
  open={removingMember !== null}
  danger
  title="Hapus anggota ruang kerja"
  message={removingMember
    ? `Keluarkan ${removingMember.display_name ?? removingMember.email} dari ruang kerja ini?`
    : ''}
  confirmLabel="Hapus anggota"
  busy={removeBusy}
  onCancel={() => (removingMember = null)}
  onConfirm={confirmRemove}
/>

<InviteWorkspaceMemberModal
  open={inviteOpen}
  workspaceId={workspaceId}
  onClose={() => (inviteOpen = false)}
  onInvited={() => {
    // Invitations panel akan memuat sendiri; tidak perlu refresh member list.
  }}
/>
