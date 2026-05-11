<script lang="ts">
  import { onMount } from 'svelte';
  import Table from '../common/Table.svelte';
  import Badge from '../common/Badge.svelte';
  import Button from '../common/Button.svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import InviteWorkspaceMemberModal from './InviteWorkspaceMemberModal.svelte';
  import {
    ACCESS_SCOPE_LABELS,
    INVITATION_STATUS_LABELS,
    WORKSPACE_ROLE_LABELS,
  } from '$lib/permissions/permission-labels.js';
  import type { WorkspaceInvitation } from '$lib/api/workspace-api.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    workspaceId: string;
    canInvite: boolean;
  }

  let { workspaceId, canInvite }: Props = $props();

  let invitations = $state<WorkspaceInvitation[]>([]);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let inviteOpen = $state(false);
  let revokingId = $state<string | null>(null);
  let revokeBusy = $state(false);

  async function load() {
    loading = true;
    loadError = null;
    try {
      const result = await workspaceStore.loadWorkspaceInvitations(workspaceId);
      if (result) invitations = result;
    } catch (err) {
      loadError =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memuat daftar undangan.';
    } finally {
      loading = false;
    }
  }

  onMount(load);

  $effect(() => {
    const unsub = workspaceStore.subscribe((s) => {
      const list = s.invitations[workspaceId];
      if (list) invitations = list;
    });
    return () => unsub();
  });

  function formatExpiry(ms: number): string {
    const d = new Date(ms);
    return d.toLocaleDateString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  async function confirmRevoke() {
    if (!revokingId) return;
    revokeBusy = true;
    try {
      await workspaceStore.revokeWorkspaceInvitation(workspaceId, revokingId);
      toastStore.success('Undangan berhasil dicabut.');
      revokingId = null;
    } catch (err) {
      toastStore.error(
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal mencabut undangan.',
      );
    } finally {
      revokeBusy = false;
    }
  }
</script>

<section class="flex flex-col gap-4">
  <header class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h3 class="text-base font-semibold text-stone-900">Undangan</h3>
      <p class="text-sm text-stone-500">
        Undangan yang masih aktif atau historis untuk ruang kerja ini.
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
    <LoadingState label="Memuat undangan..." />
  {:else}
    <Table
      headers={['Email', 'Peran', 'Cakupan', 'Status', 'Kedaluwarsa', 'Aksi']}
      empty="Belum ada undangan aktif."
      isEmpty={invitations.length === 0}
    >
      {#each invitations as inv (inv.id)}
        <tr class="hidden md:table-row">
          <td class="px-4 py-3 text-sm text-stone-900">{inv.email}</td>
          <td class="px-4 py-3 text-sm text-stone-700">
            {WORKSPACE_ROLE_LABELS[inv.role] ?? inv.role}
          </td>
          <td class="px-4 py-3 text-sm text-stone-700">
            {ACCESS_SCOPE_LABELS[inv.access_scope] ?? inv.access_scope}
          </td>
          <td class="px-4 py-3">
            <Badge
              tone={inv.status === 'pending'
                ? 'warning'
                : inv.status === 'accepted'
                  ? 'success'
                  : inv.status === 'revoked'
                    ? 'danger'
                    : 'neutral'}
            >
              {INVITATION_STATUS_LABELS[inv.status] ?? inv.status}
            </Badge>
          </td>
          <td class="px-4 py-3 text-sm text-stone-600">
            {formatExpiry(inv.expires_at)}
          </td>
          <td class="px-4 py-3 text-right">
            {#if canInvite && inv.status === 'pending'}
              <Button
                variant="ghost"
                size="sm"
                onclick={() => (revokingId = inv.id)}
              >
                Cabut
              </Button>
            {/if}
          </td>
        </tr>
      {/each}
      {#each invitations as inv (`m-${inv.id}`)}
        <div class="flex flex-col gap-2 p-4 md:hidden">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-stone-900">{inv.email}</p>
              <p class="text-xs text-stone-500">
                Kedaluwarsa {formatExpiry(inv.expires_at)}
              </p>
            </div>
            <Badge
              tone={inv.status === 'pending'
                ? 'warning'
                : inv.status === 'accepted'
                  ? 'success'
                  : 'neutral'}
            >
              {INVITATION_STATUS_LABELS[inv.status] ?? inv.status}
            </Badge>
          </div>
          <div class="flex flex-wrap gap-2 text-xs">
            <Badge tone="neutral">
              {WORKSPACE_ROLE_LABELS[inv.role] ?? inv.role}
            </Badge>
            <Badge tone="neutral">
              {ACCESS_SCOPE_LABELS[inv.access_scope] ?? inv.access_scope}
            </Badge>
          </div>
          {#if canInvite && inv.status === 'pending'}
            <Button
              variant="secondary"
              size="sm"
              onclick={() => (revokingId = inv.id)}
            >
              Cabut undangan
            </Button>
          {/if}
        </div>
      {/each}
    </Table>
  {/if}
</section>

<ConfirmDialog
  open={revokingId !== null}
  danger
  title="Cabut undangan ruang kerja"
  message="Undangan yang dicabut tidak bisa diterima oleh penerima."
  confirmLabel="Cabut undangan"
  busy={revokeBusy}
  onCancel={() => (revokingId = null)}
  onConfirm={confirmRevoke}
/>

<InviteWorkspaceMemberModal
  open={inviteOpen}
  workspaceId={workspaceId}
  onClose={() => (inviteOpen = false)}
  onInvited={() => {
    // list sudah otomatis di-update oleh store.
  }}
/>
