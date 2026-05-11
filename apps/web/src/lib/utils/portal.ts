// apps/web/src/lib/utils/portal.ts
//
// Svelte action: teleport elemen ke target (default: document.body).
// Dipakai oleh Modal agar fixed positioning selalu relatif ke viewport,
// bukan ke parent container yang mungkin punya stacking context berbeda.

export function portal(node: HTMLElement, target: HTMLElement | string = 'body') {
  let targetEl: HTMLElement | null;

  function mount() {
    if (typeof target === 'string') {
      targetEl = document.querySelector(target);
    } else {
      targetEl = target;
    }
    if (!targetEl) {
      throw new Error(`portal: target "${target}" not found`);
    }
    targetEl.appendChild(node);
  }

  function destroy() {
    if (node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }

  mount();

  return { destroy };
}
