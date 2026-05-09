<script lang="ts">
  import Select from '../common/Select.svelte';
  import { BOARD_VISIBILITY_LABELS } from '$lib/permissions/permission-labels.js';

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

  const options = ['workspace', 'private', 'assigned_only'].map((v) => ({
    value: v,
    label: BOARD_VISIBILITY_LABELS[v] ?? v,
  }));
</script>

<Select
  {id}
  bind:value
  options={options}
  {disabled}
  ariaLabel={ariaLabel ?? 'Visibilitas papan'}
  onChange={onChange}
/>
