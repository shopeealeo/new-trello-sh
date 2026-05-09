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
  import BoardMemberRoleSelect from './BoardMemberRoleSelect.svelte';
  import BoardPermissionEditor from './BoardPermissionEditor.svelte';
  import InviteBoardMemberModal from './InviteBoardMemberModal.svelte';
  import {
    BOARD_ROLE_LABELS,
    MEMBER_STATUS_LABELS,
  } from '$lib/permissions/permission-labels.js';
  import type { BoardMember } from '$lib/api/board-api.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    boardId: string;
    canManageRoles: boolean;
    canInvite: boolean;
  }

  let { boardId, canManageRoles, canInvite }: Props = $props();

  let members = $state<BoardMember[]>([]);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let inviteOpen = $state(false);

  let editingMember = $state<BoardMember | null>(null);
  let editRole = $state<BoardMember['role']>('editor');
  let editBusy = $state(false);
  let editError = $state<string | null>(null);

  let permissionMember = $state<BoardMember | null>(null);
  let removingMember = $state<BoardMember | null>(null);
  let removeBusy = $state(false);

  async function load() {
    loading = true;
    loadError = null;
    try {
      const result = await boardStore.loadBoardMembers(boardId);
      if (result) members = result;
    } catch (err) {
      loadError =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memuat daftar anggota papan.';
    } finally {
      loading = false;
    }
  }

  onMount(load);

  $effect(() => {
    const unsub = boardStore.subscribe((s) => {
      const list = s.members[boardId];
      if (list) members = list;
    });
    return () => unsub();
  });

  function openEdit(member: BoardMember) {
    editingMember = member;
    editRole = member.role;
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
      await boardStore.updateBoardMember(boardId, editingMember.user_id, {
        role: editRole,
        permissions_json: null,
      });
      toastStore.success('Anggota papan berhasil diperbarui.');
      editingMember = null;
    } catch (err) {
      editError =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memperbarui anggota papan.';
    } finally {
      editBusy = false;
    }
  }

  async function confirmRemove() {
    if (!removingMember) return;
    removeBusy = true;
    try {
      await boardStore.removeBoardMember(boardId, removingMember.user_id);
      toastStore.success('Anggota berhasil dihapus dari papan.');
      removingMember = null;
    } catch (err) {
      toastStore.error(
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal menghapus anggota papan.',
      );
    } finally {
      removeBusy = false;
    }
  }

  function buildMenu(member: BoardMember) {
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
      items.push({
        id: `perm-${member.user_id}`,
        label: 'Atur izin',
        onSelect: () => (permissionMember = member),
      });
      items.push({
        id: `remove-${member.user_id}`,
        label: 'Hapus dari papan',
        onSelect: () => (removingMember = member),
        danger: true,
      });
    }
    return items;
  }
</script>

<section class="flex flex-col gap-4">
  <header class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h3 class="text-base font-semibold text-slate-900">Anggota Papan</h3>
      <p class="text-sm text-slate-500">
        Daftar pengguna yang memiliki akses khusus ke papan ini.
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
    <LoadingState label="Memuat anggota papan..." />
  {:else if !canManageRoles && !canInvite && members.length === 0}
    <PermissionHint message="Anda tidak memiliki izin untuk mengelola anggota papan." />
  {:else}
    <Table
      headers={['Anggota', 'Peran', 'Status', 'Aksi']}
      empty="Belum ada anggota papan."
      isEmpty={members.length === 0}
    >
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
                <p class="truncate text-sm font-medium text-slate-900">
                  {member.display_name ?? member.email}
                </p>
                <p class="truncate text-xs text-slate-500">{member.email}</p>
              </div>
            </div>
          </td>
          <td class="px-4 py-3 align-top">
            <Badge tone={member.role === 'board_admin' ? 'brand' : 'neutral'}>
              {BOARD_ROLE_LABELS[member.role] ?? member.role}
            </Badge>
          </td>
          <td class="px-4 py-3 align-top">
            <Badge tone={member.status === 'active' ? 'success' : 'warning'}>
              {MEMBER_STATUS_LABELS[member.status] ?? member.status}
            </Badge>
          </td>
          <td class="px-4 py-3 align-top text-right">
            {#if buildMenu(member).length > 0}
              <DropdownMenu items={buildMenu(member)} ariaLabel="Aksi anggota papan" />
            {/if}
          </td>
        </tr>
      {/each}
      {#each members as member (`m-${member.id}`)}
        <div class="flex flex-col gap-2 p-4 md:hidden">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-slate-900">
                {member.display_name ?? member.email}
              </p>
              <p class="truncate text-xs text-slate-500">{member.email}</p>
            </div>
            {#if buildMenu(member).length > 0}
              <DropdownMenu items={buildMenu(member)} ariaLabel="Aksi anggota papan" />
            {/if}
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <Badge tone={member.role === 'board_admin' ? 'brand' : 'neutral'}>
              {BOARD_ROLE_LABELS[member.role] ?? member.role}
            </Badge>
            <Badge tone={member.status === 'active' ? 'success' : 'warning'}>
              {MEMBER_STATUS_LABELS[member.status] ?? member.status}
            </Badge>
          </div>
        </div>
      {/each}
    </Table>
  {/if}
</section>

<Modal
  open={editingMember !== null}
  title="Ubah Peran Anggota Papan"
  size="md"
  onClose={closeEdit}
>
  {#if editingMember}
    <div class="flex flex-col gap-4">
      <div class="rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <p class="font-medium text-slate-900">
          {editingMember.display_name ?? editingMember.email}
        </p>
        <p class="text-xs text-slate-500">{editingMember.email}</p>
      </div>

      <FormField label="Peran papan">
        <BoardMemberRoleSelect
          bind:value={editRole}
          onChange={(v) => (editRole = v as BoardMember['role'])}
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
  title="Hapus anggota papan"
  message={removingMember
    ? `Hapus ${removingMember.display_name ?? removingMember.email} dari papan ini?`
    : ''}
  confirmLabel="Hapus"
  busy={removeBusy}
  onCancel={() => (removingMember = null)}
  onConfirm={confirmRemove}
/>

<Modal
  open={permissionMember !== null}
  title="Atur Izin Anggota Papan"
  description="Override izin hanya berlaku pada papan ini."
  size="lg"
  onClose={() => (permissionMember = null)}
>
  {#if permissionMember}
    <BoardPermissionEditor
      boardId={boardId}
      userId={permissionMember.user_id}
      user={{
        display_name: permissionMember.display_name,
        email: permissionMember.email,
        role: permissionMember.role,
      }}
    />
  {/if}
</Modal>

<InviteBoardMemberModal
  open={inviteOpen}
  boardId={boardId}
  onClose={() => (inviteOpen = false)}
/>
