<script lang="ts">
  import Modal from './Modal.svelte';
  import Button from './Button.svelte';

  interface Props {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    busy?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  let {
    open,
    title,
    message,
    confirmLabel = 'Konfirmasi',
    cancelLabel = 'Batalkan',
    danger = false,
    busy = false,
    onConfirm,
    onCancel,
  }: Props = $props();
</script>

<Modal {open} {title} size="sm" onClose={onCancel}>
  <p class="text-sm leading-relaxed text-slate-700">{message}</p>

  {#snippet footer()}
    <Button variant="secondary" onclick={onCancel} disabled={busy}>
      {cancelLabel}
    </Button>
    <Button
      variant={danger ? 'danger' : 'primary'}
      onclick={onConfirm}
      disabled={busy}
    >
      {busy ? 'Memproses...' : confirmLabel}
    </Button>
  {/snippet}
</Modal>
