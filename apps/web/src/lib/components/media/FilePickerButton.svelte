<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    accept?: string;
    disabled?: boolean;
    onFiles: (files: File[]) => void;
  }
  let {
    accept = 'image/jpeg,image/png,image/webp,image/gif',
    disabled = false,
    onFiles,
  }: Props = $props();

  let inputRef = $state<HTMLInputElement | null>(null);

  function handleChange(event: Event) {
    const target = event.target as HTMLInputElement;
    if (!target.files || target.files.length === 0) return;
    const list = Array.from(target.files);
    onFiles(list);
    target.value = '';
  }
</script>

<div>
  <input
    bind:this={inputRef}
    type="file"
    {accept}
    class="sr-only"
    onchange={handleChange}
    aria-hidden="true"
    tabindex="-1"
  />
  <Button
    variant="secondary"
    {disabled}
    onclick={() => inputRef?.click()}
  >
    Pilih Berkas
  </Button>
</div>
