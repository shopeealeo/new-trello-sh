<script lang="ts">
  import Badge from '../common/Badge.svelte';
  import {
    BOARD_PERMISSION_GROUPS,
    type PermissionGroup,
  } from '$lib/permissions/permission-labels.js';

  /** Map key -> 'allow' | 'deny' | undefined (undefined = ikut peran). */
  interface Props {
    overrides: Record<string, 'allow' | 'deny'>;
    onChange: (key: string, next: 'allow' | 'deny' | 'default') => void;
    disabled?: boolean;
  }
  let { overrides, onChange, disabled = false }: Props = $props();

  let openGroup = $state<string | null>(null);

  function toggleGroup(id: string) {
    openGroup = openGroup === id ? null : id;
  }

  type EffectValue = 'default' | 'allow' | 'deny';
  function currentValue(key: string): EffectValue {
    const v = overrides[key];
    if (v === 'allow' || v === 'deny') return v;
    return 'default';
  }

  const OPTIONS: { value: EffectValue; label: string }[] = [
    { value: 'default', label: 'Ikuti Peran' },
    { value: 'allow', label: 'Izinkan' },
    { value: 'deny', label: 'Tolak' },
  ];
</script>

<div class="flex flex-col gap-2">
  {#each BOARD_PERMISSION_GROUPS as group (group.id)}
    {@const isOpen = openGroup === group.id}
    {@const activeCount = group.permissions.filter((p) => overrides[p.key]).length}
    <div class="rounded-xl border border-slate-200 bg-white">
      <button
        type="button"
        onclick={() => toggleGroup(group.id)}
        aria-expanded={isOpen}
        class="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left hover:bg-slate-50"
      >
        <div class="min-w-0">
          <p class="text-sm font-semibold text-slate-900">{group.title}</p>
          <p class="text-xs text-slate-500">
            {group.permissions.length} izin
            {#if activeCount > 0}
              · {activeCount} override aktif
            {/if}
          </p>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          class="h-4 w-4 shrink-0 text-slate-400 transition-transform {isOpen ? 'rotate-180' : ''}"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5 8l5 5 5-5" />
        </svg>
      </button>
      {#if isOpen}
        <div class="border-t border-slate-100">
          <ul class="divide-y divide-slate-100">
            {#each group.permissions as perm (perm.key)}
              {@const value = currentValue(perm.key)}
              <li class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div class="min-w-0">
                  <p class="text-sm text-slate-800">{perm.label}</p>
                  <p class="text-[11px] uppercase tracking-wide text-slate-400">
                    {perm.key}
                  </p>
                </div>
                <div class="inline-flex rounded-lg bg-slate-100 p-0.5" role="radiogroup">
                  {#each OPTIONS as opt (opt.value)}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={value === opt.value}
                      {disabled}
                      onclick={() => onChange(perm.key, opt.value)}
                      class="rounded-md px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed {value === opt.value
                        ? opt.value === 'deny'
                          ? 'bg-rose-600 text-white'
                          : opt.value === 'allow'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white text-slate-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'}"
                    >
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  {/each}
</div>

{#if BOARD_PERMISSION_GROUPS.length === 0}
  <Badge tone="neutral">Belum ada kelompok izin.</Badge>
{/if}
