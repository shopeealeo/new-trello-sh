<script lang="ts">
  import { onMount } from 'svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import Badge from '../common/Badge.svelte';
  import BoardPermissionGrid from './BoardPermissionGrid.svelte';
  import { BOARD_ROLE_LABELS } from '$lib/permissions/permission-labels.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';
  import type {
    BoardPermissionOverride,
    BoardUserPermissionsResponse,
  } from '$lib/api/board-api.js';

  interface Props {
    boardId: string;
    userId: string;
    user: {
      display_name: string | null;
      email: string;
      role: string;
    };
  }

  let { boardId, userId, user }: Props = $props();

  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let overrides = $state<Record<string, 'allow' | 'deny'>>({});
  let currentRole = $state<string | null>(null);
  let busyKey = $state<string | null>(null);

  function applyResponse(resp: BoardUserPermissionsResponse) {
    currentRole = resp.role;
    const map: Record<string, 'allow' | 'deny'> = {};
    for (const ov of resp.overrides) {
      if (ov.revoked_at === null && (ov.effect === 'allow' || ov.effect === 'deny')) {
        map[ov.permission_key] = ov.effect;
      }
    }
    overrides = map;
  }

  async function load() {
    loading = true;
    loadError = null;
    try {
      const resp = await boardStore.loadBoardUserPermissions(boardId, userId);
      if (resp) applyResponse(resp);
    } catch (err) {
      loadError =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memuat izin papan.';
    } finally {
      loading = false;
    }
  }

  onMount(load);

  async function handleChange(
    permissionKey: string,
    next: 'allow' | 'deny' | 'default',
  ) {
    busyKey = permissionKey;
    try {
      if (next === 'default') {
        await boardStore.removeBoardPermissionOverride(boardId, userId, permissionKey);
      } else {
        await boardStore.setBoardPermissionOverride(
          boardId,
          userId,
          permissionKey,
          { effect: next, reason: null },
        );
      }
      const snap = boardStore as unknown as {
        subscribe: (
          cb: (v: { userPermissions: Record<string, BoardUserPermissionsResponse> }) => void,
        ) => () => void;
      };
      // Re-baca cache.
      const unsub = snap.subscribe((v) => {
        const key = `${boardId}:${userId}`;
        const entry = v.userPermissions[key];
        if (entry) applyResponse(entry);
      });
      unsub();
      toastStore.success('Izin papan berhasil diperbarui.');
    } catch (err) {
      toastStore.error(
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal mengubah izin papan.',
      );
    } finally {
      busyKey = null;
    }
  }

  // Untuk mengikuti perubahan cache store tanpa boilerplate berat.
  $effect(() => {
    const unsub = boardStore.subscribe((v) => {
      const key = `${boardId}:${userId}`;
      const entry = v.userPermissions[key] as
        | BoardUserPermissionsResponse
        | undefined;
      if (entry) applyResponse(entry);
    });
    return () => unsub();
  });
</script>

{#if loading}
  <LoadingState label="Memuat izin..." />
{:else if loadError}
  <p role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
    {loadError}
  </p>
{:else}
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-3 rounded-xl bg-stone-50 px-4 py-3">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold text-stone-900 truncate">
          {user.display_name ?? user.email}
        </p>
        <p class="text-xs text-stone-500 truncate">{user.email}</p>
      </div>
      <Badge tone="brand">
        {BOARD_ROLE_LABELS[currentRole ?? user.role] ?? currentRole ?? user.role}
      </Badge>
    </div>

    <div class="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">
      Override izin mengubah akses user hanya pada papan ini. Izin default
      mengikuti peran dan permission override terakhir menang.
    </div>

    <BoardPermissionGrid
      overrides={overrides}
      onChange={handleChange}
      disabled={busyKey !== null}
    />
  </div>
{/if}
