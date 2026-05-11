<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { sessionStore } from '../../stores/session-store.js';
  import EditProfileModal from '../profile/EditProfileModal.svelte';
  import type { SessionUser } from '../../api/auth-api.js';

  interface Props {
    user: SessionUser;
    isMaster: boolean;
  }
  let { user, isMaster }: Props = $props();

  let open = $state(false);
  let editProfileOpen = $state(false);
  let buttonRef = $state<HTMLButtonElement | null>(null);
  let menuRef = $state<HTMLDivElement | null>(null);

  function initials(name: string | null, email: string): string {
    const source = (name ?? email).trim();
    if (!source) return '?';
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return (parts[0] ?? '?').slice(0, 1).toUpperCase();
    return ((parts[0] ?? '').slice(0, 1) + (parts[1] ?? '').slice(0, 1)).toUpperCase();
  }

  function onDocumentClick(event: MouseEvent) {
    if (!open) return;
    const target = event.target as Node;
    if (buttonRef?.contains(target) || menuRef?.contains(target)) return;
    open = false;
  }

  onMount(() => {
    document.addEventListener('mousedown', onDocumentClick);
  });
  onDestroy(() => {
    document.removeEventListener('mousedown', onDocumentClick);
  });

  function handleEditProfile() {
    open = false;
    editProfileOpen = true;
  }

  async function handleSignOut() {
    open = false;
    await sessionStore.signOut();
    await goto('/login', { replaceState: true });
  }
</script>

<div class="relative">
  <button
    bind:this={buttonRef}
    type="button"
    onclick={() => (open = !open)}
    aria-haspopup="menu"
    aria-expanded={open}
    class="flex items-center gap-2 rounded-full bg-white px-2 py-1.5 text-sm font-medium text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
  >
    {#if user.photo_url}
      <img
        src={user.photo_url}
        alt=""
        referrerpolicy="no-referrer"
        class="h-7 w-7 rounded-full object-cover"
      />
    {:else}
      <span class="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
        {initials(user.display_name, user.email)}
      </span>
    {/if}
    <span class="hidden max-w-[10rem] truncate sm:inline">{user.display_name ?? user.email}</span>
    <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 text-stone-400">
      <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>

  {#if open}
    <div
      bind:this={menuRef}
      role="menu"
      class="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-stone-200 bg-white p-2 shadow-lg"
    >
      <div class="rounded-lg p-3 text-sm">
        <p class="font-semibold text-stone-900 truncate">{user.display_name ?? user.email}</p>
        <p class="mt-0.5 truncate text-stone-500">{user.email}</p>
        {#if isMaster}
          <span class="mt-2 inline-flex items-center rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-inset ring-brand-100">
            Akun Master
          </span>
        {/if}
      </div>
      <div class="my-1 h-px bg-stone-100"></div>
      <button
        type="button"
        role="menuitem"
        onclick={handleEditProfile}
        class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-stone-700 hover:bg-stone-50"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
        Ubah Profil
      </button>
      <button
        type="button"
        role="menuitem"
        onclick={handleSignOut}
        class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-stone-700 hover:bg-stone-50"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
          <path d="M10 17l5-5-5-5"/>
          <path d="M15 12H3"/>
        </svg>
        Keluar
      </button>
    </div>
  {/if}
</div>

<EditProfileModal
  open={editProfileOpen}
  {user}
  onClose={() => (editProfileOpen = false)}
/>
