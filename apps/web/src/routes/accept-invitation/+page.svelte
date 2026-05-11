<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import Button from '$lib/components/common/Button.svelte';
  import LoadingState from '$lib/components/common/LoadingState.svelte';
  import { authStore } from '$lib/stores/auth-store.js';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { getAppName } from '$lib/config/env.js';
  import type { SessionPayload } from '$lib/api/auth-api.js';

  type State =
    | { kind: 'checking' }
    | { kind: 'not-logged-in' }
    | { kind: 'claimed'; payload: SessionPayload }
    | { kind: 'none'; payload: SessionPayload }
    | { kind: 'error'; message: string };

  let state = $state<State>({ kind: 'checking' });

  onMount(() => {
    if (!browser) return;
    const unsub = authStore.subscribe(async (snap) => {
      if (!snap.ready) return;
      if (!snap.firebaseUser) {
        state = { kind: 'not-logged-in' };
        return;
      }
      state = { kind: 'checking' };
      const payload = await sessionStore.bootstrap();
      if (!payload) {
        const err = sessionStore.snapshot().error;
        state = {
          kind: 'error',
          message:
            err?.message ??
            'Gagal memeriksa undangan. Silakan coba lagi sebentar.',
        };
        return;
      }
      const totalClaimed =
        payload.claimed_invitations.workspace + payload.claimed_invitations.board;
      if (totalClaimed > 0) {
        state = { kind: 'claimed', payload };
      } else {
        state = { kind: 'none', payload };
      }
    });
    return () => unsub();
  });

  async function goToLogin() {
    await goto('/login');
  }
  async function goToApp() {
    await goto('/app');
  }
</script>

<svelte:head>
  <title>Terima undangan — {getAppName()}</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-stone-50 px-4">
  <div class="w-full max-w-lg rounded-2xl bg-white p-8 shadow-soft ring-1 ring-stone-200">
    <h1 class="text-2xl font-semibold text-stone-900">Terima Undangan</h1>

    {#if state.kind === 'checking'}
      <p class="mt-3 text-sm text-stone-600">
        Sedang memeriksa undangan untuk akun Anda...
      </p>
      <div class="mt-6">
        <LoadingState label="Memproses undangan..." />
      </div>
    {:else if state.kind === 'not-logged-in'}
      <p class="mt-3 text-sm leading-relaxed text-stone-600">
        Masuk terlebih dahulu untuk menerima undangan. Undangan akan otomatis
        diproses setelah Anda berhasil masuk dengan akun Google yang sesuai.
      </p>
      <div class="mt-6">
        <Button variant="primary" onclick={goToLogin} extraClass="w-full">
          Masuk terlebih dahulu
        </Button>
      </div>
    {:else if state.kind === 'claimed'}
      <p class="mt-3 text-sm text-stone-700">
        Undangan berhasil diproses. Anda telah ditambahkan ke
        {state.payload.claimed_invitations.workspace} ruang kerja dan
        {state.payload.claimed_invitations.board} papan.
      </p>
      <div class="mt-6">
        <Button variant="primary" onclick={goToApp} extraClass="w-full">
          Masuk ke Aplikasi
        </Button>
      </div>
    {:else if state.kind === 'none'}
      <p class="mt-3 text-sm text-stone-700">
        Tidak ada undangan aktif untuk email ini. Anda tetap bisa masuk ke
        aplikasi jika sudah terdaftar sebagai anggota ruang kerja atau papan.
      </p>
      <div class="mt-6">
        <Button variant="primary" onclick={goToApp} extraClass="w-full">
          Masuk ke Aplikasi
        </Button>
      </div>
    {:else if state.kind === 'error'}
      <p role="alert" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
        {state.message}
      </p>
      <div class="mt-6">
        <Button variant="secondary" onclick={goToLogin} extraClass="w-full">
          Kembali ke halaman masuk
        </Button>
      </div>
    {/if}
  </div>
</div>
