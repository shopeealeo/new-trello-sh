<script lang="ts">
  interface Props {
    checked: boolean;
    onChange: (value: boolean) => void;
    label?: string;
    disabled?: boolean;
  }
  let { checked, onChange, label, disabled = false }: Props = $props();
</script>

<label class="inline-flex items-center gap-2 text-sm text-slate-700">
  <input
    type="checkbox"
    checked={checked}
    {disabled}
    onchange={(e) => onChange((e.target as HTMLInputElement).checked)}
    class="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-200"
  />
  {#if label}<span>{label}</span>{/if}
</label>
