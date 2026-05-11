<script lang="ts">
  import Select from '../common/Select.svelte';
  import TextInput from '../common/TextInput.svelte';
  import Button from '../common/Button.svelte';
  import FormField from '../common/FormField.svelte';
  import type { ActivityFilters, ActivityCategory } from '$lib/api/activity-api.js';
  import { ACTIVITY_CATEGORY_LABELS } from '$lib/permissions/activity-labels.js';

  interface Props {
    filters: ActivityFilters;
    onChange: (filters: ActivityFilters) => void;
    onReset: () => void;
  }

  let { filters, onChange, onReset }: Props = $props();

  let category = $state<string>('');
  let entityType = $state<string>('');
  let q = $state<string>('');
  let fromDate = $state<string>('');
  let toDate = $state<string>('');

  $effect(() => {
    category = filters.category ?? '';
    entityType = filters.entity_type ?? '';
    q = filters.q ?? '';
    fromDate = filters.from
      ? new Date(filters.from).toISOString().slice(0, 10)
      : '';
    toDate = filters.to ? new Date(filters.to).toISOString().slice(0, 10) : '';
  });

  function apply() {
    const next: ActivityFilters = {};
    if (category) next.category = category as ActivityCategory;
    if (entityType) next.entity_type = entityType;
    if (q.trim().length > 0) next.q = q.trim();
    if (fromDate) next.from = new Date(`${fromDate}T00:00:00Z`).getTime();
    if (toDate) next.to = new Date(`${toDate}T23:59:59Z`).getTime();
    onChange(next);
  }
</script>

<form
  onsubmit={(e) => {
    e.preventDefault();
    apply();
  }}
  class="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4"
>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
    <FormField label="Kategori">
      <Select
        bind:value={category}
        options={[
          { value: '', label: 'Semua kategori' },
          ...Object.entries(ACTIVITY_CATEGORY_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
        ]}
      />
    </FormField>
    <FormField label="Jenis Entitas">
      <Select
        bind:value={entityType}
        options={[
          { value: '', label: 'Semua entitas' },
          { value: 'workspace', label: 'Ruang Kerja' },
          { value: 'board', label: 'Papan' },
          { value: 'list', label: 'Daftar' },
          { value: 'card', label: 'Kartu' },
          { value: 'comment', label: 'Komentar' },
          { value: 'workspace_member', label: 'Anggota Ruang Kerja' },
          { value: 'board_member', label: 'Anggota Papan' },
          { value: 'board_permission', label: 'Izin Papan' },
        ]}
      />
    </FormField>
    <FormField label="Kata kunci">
      <TextInput bind:value={q} placeholder="Cari ringkasan..." maxlength={200} />
    </FormField>
    <FormField label="Dari tanggal">
      <input
        type="date"
        bind:value={fromDate}
        class="block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
        aria-label="Dari tanggal"
      />
    </FormField>
    <FormField label="Sampai tanggal">
      <input
        type="date"
        bind:value={toDate}
        class="block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
        aria-label="Sampai tanggal"
      />
    </FormField>
  </div>
  <div class="flex flex-wrap gap-2">
    <Button type="submit" variant="primary" size="sm">Terapkan Filter</Button>
    <Button variant="ghost" size="sm" onclick={onReset}>Atur Ulang</Button>
  </div>
</form>
