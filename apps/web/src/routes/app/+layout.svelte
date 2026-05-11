<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import AuthLoading from '$lib/components/auth/AuthLoading.svelte';
  import ErrorState from '$lib/components/common/ErrorState.svelte';
  import ToastHost from '$lib/components/common/ToastHost.svelte';
  import CommandCenter from '$lib/components/command/CommandCenter.svelte';
  import { authStore } from '$lib/stores/auth-store.js';
  import { sessionStore, type SessionStoreState } from '$lib/stores/session-store.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';

  interface Props {
    children?: Snippet;
  }
  let { children }: Props = $props();

  let authReady = $state(false);
  let firebaseUser = $state<{ email: string | null } | null>(null);
  let sessionState = $state<SessionStoreState>({
    status: 'idle',
    session: null,
    error: null,
    hydrated: false,
  });

  onMount(() => {
    if (!browser) return;

    // Request camera permission on mobile for photo capture feature
    if ('mediaDevices' in navigator && 'getUserMedia' in navigator.mediaDevices) {
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (isMobile) {
        navigator.mediaDevices.getUserMedia({ video: true })
          .then((stream) => {
            // Permission granted — stop stream immediately (we just needed the permission)
            stream.getTracks().forEach((track) => track.stop());
          })
          .catch(() => {
            // User denied — that's okay, they can grant later when using camera
          });
      }
    }

    const unsubAuth = authStore.subscribe(async (state) => {
      authReady = state.ready;
      firebaseUser = state.firebaseUser;
      if (!state.ready) return;

      if (!state.firebaseUser) {
        await goto('/login', { replaceState: true });
        sessionStore.clear();
        workspaceStore.reset();
        return;
      }

      const snap = sessionStore.snapshot();
      if (
        snap.status === 'idle' ||
        (snap.status === 'error' && snap.error?.code !== 'NOT_INVITED')
      ) {
        const payload = await sessionStore.bootstrap();
        if (payload) {
          workspaceStore.hydrateFromSession({
            workspaces: payload.visible_workspaces,
            boards: payload.visible_boards,
            canCreateWorkspace: payload.can_create_workspace,
          });
        }
      }
    });

    const unsubSession = sessionStore.subscribe(async (state) => {
      sessionState = state;
      if (state.status === 'ready' && state.session) {
        workspaceStore.hydrateFromSession({
          workspaces: state.session.visible_workspaces,
          boards: state.session.visible_boards,
          canCreateWorkspace: state.session.can_create_workspace,
        });
      }
      if (state.status === 'error' && state.error?.code === 'NOT_INVITED') {
        await goto('/not-invited', { replaceState: true });
      }
    });

    return () => {
      unsubAuth();
      unsubSession();
    };
  });

  async function handleRetry() {
    const payload = await sessionStore.bootstrap();
    if (payload) {
      workspaceStore.hydrateFromSession({
        workspaces: payload.visible_workspaces,
        boards: payload.visible_boards,
        canCreateWorkspace: payload.can_create_workspace,
      });
    }
  }
</script>

<ToastHost />
<CommandCenter />

{#if !authReady || !firebaseUser || sessionState.status === 'idle' || sessionState.status === 'loading'}
  <AuthLoading />
{:else if sessionState.status === 'error' && sessionState.error?.code !== 'NOT_INVITED'}
  <div class="flex min-h-screen items-center justify-center bg-stone-50 px-4">
    <div class="w-full max-w-lg">
      <ErrorState
        title="Gagal memuat sesi"
        message={sessionState.error?.message ?? 'Terjadi kesalahan.'}
        onRetry={handleRetry}
      />
    </div>
  </div>
{:else if sessionState.status === 'ready' && sessionState.session}
  {#if children}{@render children()}{/if}
{:else}
  <AuthLoading />
{/if}
