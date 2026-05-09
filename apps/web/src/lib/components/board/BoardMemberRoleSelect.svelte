<script lang="ts">
  import Select from '../common/Select.svelte';
  import { BOARD_ROLE_LABELS } from '$lib/permissions/permission-labels.js';

  interface Props {
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    id?: string;
    ariaLabel?: string;
  }

  let {
    value = $bindable(''),
    onChange,
    disabled = false,
    id,
    ariaLabel,
  }: Props = $props();

  const options = [
    'board_admin',
    'manager',
    'editor',
    'commenter',
    'viewer',
    'external_client',
  ].map((r) => ({
    value: r,
    label: BOARD_ROLE_LABELS[r] ?? r,
  }));
</script>

<Select
  {id}
  bind:value
  options={options}
  {disabled}
  ariaLabel={ariaLabel ?? 'Peran papan'}
  onChange={onChange}
/>
