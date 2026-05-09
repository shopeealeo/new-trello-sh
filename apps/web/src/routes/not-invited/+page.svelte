<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import NotInvitedCard from '$lib/components/auth/NotInvitedCard.svelte';
  import { authStore } from '$lib/stores/auth-store.js';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { logoutFirebase } from '$lib/firebase/auth.js';
  import { getAppName } from '$lib/config/env.js';

  let email = $state<string | null>(null);

  onMount(() => {
    const unsub = authStore.subscribe((state) => {
      email = state.firebaseUser?.email ?? null;
    });
    return () => unsub();
  });

  async function handleSwitchAccount() {
    try {
      await logoutFirebase();
    } finally {
      sessionStore.clear();
      authStore.reset();
      await goto('/login', { replaceState: true });
    }
  }
</script>

<svelte:head>
  <title>Akun belum diundang — {getAppName()}</title>
</svelte:head>

<NotInvitedCard {email} onSwitchAccount={handleSwitchAccount} />
