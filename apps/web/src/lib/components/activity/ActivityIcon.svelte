<script lang="ts">
  import type { ActivityCategory } from '$lib/api/activity-api.js';

  interface Props {
    category: ActivityCategory;
  }
  let { category }: Props = $props();

  const toneMap: Record<ActivityCategory, string> = {
    comments: 'bg-sky-100 text-sky-700',
    deletions: 'bg-rose-100 text-rose-700',
    edits: 'bg-amber-100 text-amber-700',
    structure_changes: 'bg-brand-100 text-brand-700',
    movement: 'bg-indigo-100 text-indigo-700',
    attachments: 'bg-violet-100 text-violet-700',
    permissions: 'bg-orange-100 text-orange-700',
    invitations: 'bg-emerald-100 text-emerald-700',
    backups: 'bg-slate-100 text-slate-700',
    purges: 'bg-slate-100 text-slate-700',
    system: 'bg-slate-100 text-slate-700',
    security: 'bg-rose-100 text-rose-700',
  };
</script>

<span
  class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full {toneMap[category]}"
  aria-hidden="true"
>
  <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
    {#if category === 'comments'}
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    {:else if category === 'deletions'}
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    {:else if category === 'movement'}
      <path d="M5 12h14M13 6l6 6-6 6" />
    {:else if category === 'permissions' || category === 'security'}
      <path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z" />
    {:else if category === 'invitations'}
      <path d="M4 4h16v16H4z" />
      <path d="M4 4l8 8 8-8" />
    {:else if category === 'attachments'}
      <path d="M21.44 11.05l-9.19 9.19a5 5 0 0 1-7.07-7.07l9.19-9.19a3.5 3.5 0 0 1 4.95 4.95L10.13 18.11a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    {:else}
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    {/if}
  </svg>
</span>
