<script lang="ts">
  import Select from '../common/Select.svelte';
  import { WORKSPACE_ROLE_LABELS } from '$lib/permissions/permission-labels.js';

  interface Props {
    /** Peran yang tersedia. Owner disembunyikan saat invite namun bisa muncul untuk daftar anggota. */
    includeOwner?: boolean;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    id?: string;
    ariaLabel?: string;
  }

  let {
    includeOwner = false,
    value = $bindable(''),
    onChange,
    disabled = false,
    id,
    ariaLabel,
  }: Props = $props();

  const baseRoles = [
    'admin',
    'manager',
    'member',
    'viewer',
    'limited_guest',
  ];

  let options = $derived(
    (includeOwner ? ['owner', ...baseRoles] : baseRoles).map((r) => ({
      value: r,
      label: WORKSPACE_ROLE_LABELS[r] ?? r,
    })),
  );
</script>

<Select
  {id}
  bind:value
  options={options}
  {disabled}
  ariaLabel={ariaLabel ?? 'Peran'}
  onChange={onChange}
/>
