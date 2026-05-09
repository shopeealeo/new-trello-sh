<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    disabled?: boolean;
    onCapture: (file: File) => void;
  }
  let { disabled = false, onCapture }: Props = $props();

  let inputRef = $state<HTMLInputElement | null>(null);

  function handleChange(event: Event) {
    const target = event.target as HTMLInputElement;
    if (!target.files || target.files.length === 0) return;
    const file = target.files[0];
    if (file) {
      onCapture(file);
    }
    target.value = '';
  }
</script>

<div>
  <!-- capture=environment membuka kamera belakang di Android dan kamera
       umumnya di iOS. Desktop akan jatuh ke file picker. -->
  <input
    bind:this={inputRef}
    type="file"
    accept="image/*"
    capture="environment"
    class="sr-only"
    onchange={handleChange}
    aria-hidden="true"
    tabindex="-1"
  />
  <Button
    variant="primary"
    {disabled}
    onclick={() => inputRef?.click()}
  >
    Ambil dari Kamera
  </Button>
</div>
