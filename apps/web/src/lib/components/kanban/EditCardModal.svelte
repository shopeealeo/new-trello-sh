<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import TextArea from '../common/TextArea.svelte';
  import Select from '../common/Select.svelte';
  import Button from '../common/Button.svelte';
  import type { CardPriority, KanbanCardRow } from '$lib/api/board-api.js';

  interface Props {
    open: boolean;
    card: KanbanCardRow;
    onClose: () => void;
    onSave: (patch: {
      title: string;
      description: string | null;
      priority: CardPriority | null;
      due_at: number | null;
    }) => Promise<void>;
  }

  let { open, card, onClose, onSave }: Props = $props();

  let title = $state('');
  let description = $state('');
  let priority = $state<CardPriority | ''>('');
  let dueDate = $state('');
  let busy = $state(false);
  let errorMessage = $state<string | null>(null);

  $effect(() => {
    if (open) {
      title = card.title;
      description = card.description ?? '';
      priority = card.priority ?? '';
      dueDate = card.due_at ? new Date(card.due_at).toISOString().slice(0, 10) : '';
      errorMessage = null;
    }
  });

  async function handleSubmit() {
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      errorMessage = 'Judul kartu wajib diisi.';
      return;
    }
    busy = true;
    try {
      const dueAtValue =
        dueDate.length > 0 ? new Date(`${dueDate}T00:00:00Z`).getTime() : null;
      await onSave({
        title: trimmed,
        description: description.trim() ? description.trim() : null,
        priority: priority === '' ? null : priority,
        due_at: dueAtValue,
      });
      onClose();
    } catch {
      errorMessage = 'Gagal menyimpan perubahan. Silakan coba lagi.';
    } finally {
      busy = false;
    }
  }
</script>

<Modal {open} title="Ubah Kartu" size="md" onClose={() => (busy ? undefined : onClose())}>
  <form
    onsubmit={(e) => {
      e.preventDefault();
      handleSubmit();
    }}
    class="flex flex-col gap-4"
  >
    <FormField label="Judul kartu" required>
      <TextInput bind:value={title} maxlength={200} />
    </FormField>
    <FormField label="Deskripsi">
      <TextArea bind:value={description} rows={4} maxlength={10000} />
    </FormField>
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField label="Prioritas">
        <Select
          bind:value={priority as unknown as string}
          onChange={(v) => (priority = v as CardPriority | '')}
          options={[
            { value: '', label: 'Tanpa prioritas' },
            { value: 'low', label: 'Rendah' },
            { value: 'normal', label: 'Normal' },
            { value: 'high', label: 'Tinggi' },
            { value: 'urgent', label: 'Mendesak' },
          ]}
        />
      </FormField>
      <FormField label="Tenggat waktu" hint="Opsional. Format tanggal dalam zona waktu UTC.">
        <input
          type="date"
          bind:value={dueDate}
          class="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
          aria-label="Tenggat waktu"
        />
      </FormField>
    </div>

    {#if errorMessage}
      <p role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
        {errorMessage}
      </p>
    {/if}
  </form>

  {#snippet footer()}
    <Button variant="secondary" onclick={onClose} disabled={busy}>Batalkan</Button>
    <Button variant="primary" onclick={handleSubmit} disabled={busy}>
      {busy ? 'Memproses...' : 'Simpan perubahan'}
    </Button>
  {/snippet}
</Modal>
