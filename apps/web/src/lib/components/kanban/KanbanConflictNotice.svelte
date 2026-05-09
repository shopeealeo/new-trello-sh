<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    message: string;
    onRetry: () => void;
  }
  let { message, onRetry }: Props = $props();
</script>

<div role="alert" class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
  <p>{message}</p>
  <div class="mt-3">
    <Button variant="secondary" size="sm" onclick={onRetry}>Muat ulang</Button>
  </div>
</div>
