<script lang="ts">
  import Badge from '../common/Badge.svelte';
  import { BOARD_VISIBILITY_LABELS } from '$lib/permissions/permission-labels.js';

  interface Props {
    visibility: 'workspace' | 'private' | 'assigned_only';
  }
  let { visibility }: Props = $props();

  const tone = $derived(
    visibility === 'private'
      ? 'warning'
      : visibility === 'assigned_only'
        ? 'neutral'
        : 'neutral',
  );
</script>

<Badge {tone}>
  {BOARD_VISIBILITY_LABELS[visibility] ?? visibility}
</Badge>
