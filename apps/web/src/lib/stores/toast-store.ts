// apps/web/src/lib/stores/toast-store.ts
//
// Toast global sederhana. Setiap toast hilang otomatis setelah durasi tertentu.
// Tidak pakai library — Svelte store + setTimeout cukup untuk kebutuhan Tahap 10.

import { writable } from 'svelte/store';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
  /** Durasi dalam milidetik. Default 4000. */
  duration?: number;
}

const { subscribe, update } = writable<ToastItem[]>([]);

function genId(): string {
  return `toast-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`;
}

function push(tone: ToastTone, message: string, duration = 4000): string {
  const id = genId();
  update((items) => [...items, { id, tone, message, duration }]);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => dismiss(id), duration);
  }
  return id;
}

function dismiss(id: string): void {
  update((items) => items.filter((t) => t.id !== id));
}

export const toastStore = {
  subscribe,
  success(message: string, duration?: number) {
    return push('success', message, duration);
  },
  error(message: string, duration?: number) {
    return push('error', message, duration ?? 5000);
  },
  info(message: string, duration?: number) {
    return push('info', message, duration);
  },
  warning(message: string, duration?: number) {
    return push('warning', message, duration);
  },
  dismiss,
};
