<script lang="ts">
  import UserMenu from './UserMenu.svelte';
  import Badge from '../common/Badge.svelte';
  import type { SessionUser } from '../../api/auth-api.js';

  interface Props {
    user: SessionUser;
    isMaster: boolean;
    title?: string;
  }
  let { user, isMaster, title }: Props = $props();
</script>

<header class="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:px-6">
  <div class="flex items-center gap-3">
    {#if title}
      <h1 class="text-sm font-semibold text-slate-800 md:text-base">{title}</h1>
    {:else}
      <span class="text-sm text-slate-500">Dasbor</span>
    {/if}
    {#if isMaster}
      <Badge tone="brand">Akun Master</Badge>
    {/if}
  </div>
  <UserMenu {user} {isMaster} />
</header>
