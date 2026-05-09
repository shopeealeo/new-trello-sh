<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import AuthLoading from '$lib/components/auth/AuthLoading.svelte';
  import { authStore } from '$lib/stores/auth-store.js';

  // Halaman root: redirect berdasarkan status auth Firebase.
  // - Belum login → /login
  // - Sudah login → /app (layout /app yang akan bootstrap sesi backend)
  onMount(async () => {
    if (!browser) return;
    const unsub = authStore.subscribe(async (state) => {
      if (!state.ready) return;
      unsub();
      if (state.firebaseUser) {
        await goto('/app', { replaceState: true });
      } else {
        await goto('/login', { replaceState: true });
      }
    });
    // Paksa evaluasi immediate supaya kalau state sudah ready, kita langsung redirect.
    void get(authStore);
  });
</script>

<AuthLoading />
