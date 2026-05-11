<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import { page } from '$app/stores';
  import GoogleLoginButton from '$lib/components/auth/GoogleLoginButton.svelte';
  import { authStore } from '$lib/stores/auth-store.js';
  import { signInWithGoogle, type FirebaseAuthError } from '$lib/firebase/auth.js';
  import { authStrings } from '$lib/i18n/auth.js';
  import { errorStrings } from '$lib/i18n/errors.js';
  import { getAppName } from '$lib/config/env.js';

  let signingIn = $state(false);
  let errorMessage = $state<string | null>(null);

  $effect(() => {
    const reason = $page.url.searchParams.get('reason');
    if (reason === 'session_expired' && !errorMessage) {
      errorMessage = errorStrings.sessionExpired;
    }
  });

  onMount(() => {
    if (!browser) return;
    const unsub = authStore.subscribe(async (state) => {
      if (state.ready && state.firebaseUser) {
        await goto('/app', { replaceState: true });
      }
    });
    return () => unsub();
  });

  async function handleSignIn() {
    signingIn = true;
    errorMessage = null;
    try {
      await signInWithGoogle();
      // Redirect akan ditangani oleh observer di atas ketika Firebase selesai set user.
    } catch (err) {
      const friendly = (err as FirebaseAuthError).friendlyMessage ?? errorStrings.generic;
      errorMessage = friendly;
    } finally {
      signingIn = false;
    }
  }
</script>

<svelte:head>
  <title>Masuk — {getAppName()}</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-stone-50 px-4">
  <div class="w-full max-w-md rounded-2xl bg-white p-8 shadow-soft ring-1 ring-stone-200">
    <div class="text-center">
      <span class="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="4" width="7" height="16" rx="1.5" />
          <rect x="14" y="4" width="7" height="10" rx="1.5" />
        </svg>
      </span>
      <h1 class="mt-4 text-2xl font-semibold tracking-tight text-stone-900">
        {authStrings.loginPage.title}
      </h1>
      <p class="mt-2 text-sm leading-relaxed text-stone-600">
        {authStrings.loginPage.subtitle}
      </p>
    </div>

    <div class="mt-6">
      <GoogleLoginButton loading={signingIn} onclick={handleSignIn} />
    </div>

    {#if errorMessage}
      <p role="alert" class="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
        {errorMessage}
      </p>
    {/if}

    <p class="mt-6 text-center text-xs text-stone-500">
      {authStrings.loginPage.footer}
    </p>
  </div>
</div>
