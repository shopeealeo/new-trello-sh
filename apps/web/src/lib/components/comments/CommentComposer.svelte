<script lang="ts">
  import Button from '../common/Button.svelte';
  import TextArea from '../common/TextArea.svelte';

  interface Props {
    disabled?: boolean;
    onSubmit: (body: string) => Promise<void>;
  }

  let { disabled = false, onSubmit }: Props = $props();

  let body = $state('');
  let busy = $state(false);

  async function handleSubmit() {
    const trimmed = body.trim();
    if (!trimmed) return;
    busy = true;
    try {
      await onSubmit(trimmed);
      body = '';
    } catch {
      // onSubmit sudah menampilkan toast error.
    } finally {
      busy = false;
    }
  }

  function handleKey(event: KeyboardEvent) {
    // Enter = kirim, Shift+Enter = newline.
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  }
</script>

<form
  onsubmit={(e) => {
    e.preventDefault();
    void handleSubmit();
  }}
  class="flex flex-col gap-2"
>
  <div onkeydown={handleKey} role="none">
    <TextArea
      bind:value={body}
      rows={3}
      maxlength={5000}
      placeholder="Tulis komentar... (Enter untuk kirim, Shift+Enter untuk baris baru)"
      disabled={disabled || busy}
      ariaLabel="Tulis komentar"
    />
  </div>
  <div class="flex items-center justify-between gap-2">
    <p class="text-xs text-slate-500">Enter untuk kirim, Shift+Enter untuk baris baru.</p>
    <Button
      type="submit"
      variant="primary"
      size="sm"
      disabled={disabled || busy || body.trim().length === 0}
    >
      {busy ? 'Mengirim...' : 'Kirim'}
    </Button>
  </div>
</form>
