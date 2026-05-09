<script lang="ts">
  import Button from '../common/Button.svelte';
  import { authStrings } from '../../i18n/auth.js';

  interface Props {
    onSwitchAccount: () => void;
    email?: string | null;
  }
  let { onSwitchAccount, email }: Props = $props();
</script>

<div class="flex min-h-screen items-center justify-center bg-slate-50 px-4">
  <div class="w-full max-w-lg rounded-2xl bg-white p-8 shadow-soft ring-1 ring-slate-200">
    <span class="inline-flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700" aria-hidden="true">
      <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      </svg>
    </span>
    <h1 class="mt-4 text-2xl font-semibold text-slate-900">{authStrings.notInvitedPage.title}</h1>
    <p class="mt-2 text-sm leading-relaxed text-slate-600">{authStrings.notInvitedPage.body}</p>
    {#if email}
      <p class="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        {authStrings.signedInAs}: <span class="font-medium text-slate-900">{email}</span>
      </p>
    {/if}
    <div class="mt-6">
      <Button variant="secondary" size="md" onclick={onSwitchAccount} extraClass="w-full">
        {authStrings.notInvitedPage.switchAccount}
      </Button>
    </div>
  </div>
</div>
