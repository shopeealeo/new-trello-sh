<script lang="ts">
  import { goto } from '$app/navigation';
  import Button from '$lib/components/common/Button.svelte';
  import { authStrings } from '$lib/i18n/auth.js';
  import { getAppName } from '$lib/config/env.js';

  async function handleGoToLogin() {
    await goto('/login');
  }
</script>

<svelte:head>
  <title>Terima undangan — {getAppName()}</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-slate-50 px-4">
  <div class="w-full max-w-lg rounded-2xl bg-white p-8 shadow-soft ring-1 ring-slate-200">
    <h1 class="text-2xl font-semibold text-slate-900">{authStrings.acceptInvitationPage.title}</h1>
    <p class="mt-3 text-sm leading-relaxed text-slate-600">
      {authStrings.acceptInvitationPage.body}
    </p>
    <div class="mt-6">
      <Button variant="primary" size="md" onclick={handleGoToLogin} extraClass="w-full">
        {authStrings.acceptInvitationPage.goToLogin}
      </Button>
    </div>
  </div>
</div>
