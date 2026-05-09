<script lang="ts">
  import Select from '../common/Select.svelte';
  import { ACCESS_SCOPE_LABELS } from '$lib/permissions/permission-labels.js';

  interface Props {
    value: string;
    onChange: (value: string) => void;
    /** Bila role = limited_guest, akses hanya bisa assigned_boards_only. */
    lockedToAssignedOnly?: boolean;
    disabled?: boolean;
    id?: string;
    ariaLabel?: string;
  }

  let {
    value = $bindable(''),
    onChange,
    lockedToAssignedOnly = false,
    disabled = false,
    id,
    ariaLabel,
  }: Props = $props();

  let options = $derived([
    {
      value: 'full_workspace',
      label: ACCESS_SCOPE_LABELS.full_workspace ?? 'Seluruh Ruang Kerja',
      disabled: lockedToAssignedOnly,
    },
    {
      value: 'assigned_boards_only',
      label:
        ACCESS_SCOPE_LABELS.assigned_boards_only ??
        'Hanya Papan yang Diberikan',
    },
  ]);
</script>

<Select
  {id}
  bind:value
  options={options}
  disabled={disabled}
  ariaLabel={ariaLabel ?? 'Cakupan akses'}
  onChange={onChange}
/>
