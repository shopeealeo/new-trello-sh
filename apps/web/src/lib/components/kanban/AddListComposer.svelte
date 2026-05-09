<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    disabled?: boolean;
    onSubmit: (name: string) => Promise<void> | void;
  }
  let { disabled = false, onSubmit }: Props = $props();

  let open = $state(false);
  let name = $state('');
  let busy = $state(false);
  let inputRef = $state<HTMLInputElement | null>(null);

  async function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    busy = true;
    try {
      await onSubmit(trimmed);
      name = '';
      open = false;
    } finally {
      busy = false;
    }
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      open = false;
      name = '';
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => inputRef?.focus(), 0);
    }
  });
</script>

<div class="w-72 shrink-0">
  {#if !open}
    <button
      type="button"
      {disabled}
      onclick={() => (open = true)}
      class="flex w-full items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/60 px-3 py-3 text-sm font-medium text-slate-600 hover:border-brand-400 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
        <path d="M10 4v12M4 10h12" />
      </svg>
      Tambah Daftar
    </button>
  {:else}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        handleSubmit();
      }}
      class="flex flex-col gap-2 rounded-xl bg-white p-3 shadow-soft ring-1 ring-slate-200"
    >
      <input
        bind:this={inputRef}
        bind:value={name}
        type="text"
        placeholder="Nama daftar"
        maxlength={120}
        onkeydown={handleKey}
        aria-label="Nama daftar"
        class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
      <div class="flex items-center gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={busy || name.trim().length === 0}>
          {busy ? 'Memproses...' : 'Tambah Daftar'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onclick={() => {
            open = false;
            name = '';
          }}
        >
          Batalkan
        </Button>
      </div>
    </form>
  {/if}
</div>
