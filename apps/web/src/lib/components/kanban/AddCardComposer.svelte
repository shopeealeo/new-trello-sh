<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    disabled?: boolean;
    onSubmit: (title: string) => Promise<void> | void;
  }
  let { disabled = false, onSubmit }: Props = $props();

  let open = $state(false);
  let title = $state('');
  let busy = $state(false);
  let inputRef = $state<HTMLTextAreaElement | null>(null);

  async function handleSubmit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    busy = true;
    try {
      await onSubmit(trimmed);
      title = '';
      // biarkan open supaya user bisa tambah kartu berikutnya cepat.
      setTimeout(() => inputRef?.focus(), 0);
    } finally {
      busy = false;
    }
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    } else if (event.key === 'Escape') {
      open = false;
      title = '';
    }
  }

  $effect(() => {
    if (open) setTimeout(() => inputRef?.focus(), 0);
  });
</script>

<div class="w-full">
  {#if !open}
    <button
      type="button"
      {disabled}
      onclick={() => (open = true)}
      class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
        <path d="M10 4v12M4 10h12" />
      </svg>
      Tambah Kartu
    </button>
  {:else}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        handleSubmit();
      }}
      class="flex flex-col gap-2 rounded-lg bg-white p-2 ring-1 ring-stone-200"
    >
      <textarea
        bind:this={inputRef}
        bind:value={title}
        rows={2}
        placeholder="Judul kartu"
        maxlength={200}
        aria-label="Judul kartu"
        onkeydown={handleKey}
        class="w-full resize-none rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      ></textarea>
      <div class="flex items-center gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={busy || title.trim().length === 0}>
          {busy ? 'Memproses...' : 'Tambah Kartu'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onclick={() => {
            open = false;
            title = '';
          }}
        >
          Batalkan
        </Button>
      </div>
    </form>
  {/if}
</div>
