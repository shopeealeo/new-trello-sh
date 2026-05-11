// apps/web/src/lib/stores/board-filter-store.ts
//
// Store filter kartu client-side. Tidak ada API call — semua filtering
// dilakukan di frontend terhadap snapshot kanban yang sudah ada di store.
//
// Filter aktif jika salah satu dari:
//   - text: judul kartu mengandung string (case-insensitive)
//   - labelIds: kartu punya minimal satu label yang ada di set ini
//   - assigneeIds: kartu dibuat oleh user yang ada di set ini
//
// Kartu yang tidak cocok disembunyikan (hidden) di KanbanList.

import { derived, writable } from 'svelte/store';

export interface BoardFilter {
  text: string;
  labelIds: Set<string>;
  assigneeIds: Set<string>;
}

const EMPTY_FILTER: BoardFilter = {
  text: '',
  labelIds: new Set(),
  assigneeIds: new Set(),
};

function createBoardFilterStore() {
  const inner = writable<BoardFilter>({ ...EMPTY_FILTER, labelIds: new Set(), assigneeIds: new Set() });

  function setTextFilter(text: string) {
    inner.update((f) => ({ ...f, text }));
  }

  function toggleLabel(labelId: string) {
    inner.update((f) => {
      const next = new Set(f.labelIds);
      if (next.has(labelId)) next.delete(labelId);
      else next.add(labelId);
      return { ...f, labelIds: next };
    });
  }

  function toggleAssignee(userId: string) {
    inner.update((f) => {
      const next = new Set(f.assigneeIds);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return { ...f, assigneeIds: next };
    });
  }

  function clearAll() {
    inner.set({ text: '', labelIds: new Set(), assigneeIds: new Set() });
  }

  return {
    subscribe: inner.subscribe,
    setTextFilter,
    toggleLabel,
    toggleAssignee,
    clearAll,
  };
}

export const boardFilterStore = createBoardFilterStore();

/** True jika ada filter aktif. */
export const isFilterActive = derived(boardFilterStore, ($f) => {
  return $f.text.trim().length > 0 || $f.labelIds.size > 0 || $f.assigneeIds.size > 0;
});

/** Fungsi helper: apakah sebuah kartu lolos filter. */
export function cardMatchesFilter(
  card: {
    title: string;
    labels?: { id: string }[];
    created_by?: string | null;
  },
  filter: BoardFilter,
): boolean {
  // Text filter
  if (filter.text.trim().length > 0) {
    const needle = filter.text.trim().toLowerCase();
    if (!card.title.toLowerCase().includes(needle)) return false;
  }

  // Label filter — kartu harus punya minimal satu label yang dipilih
  if (filter.labelIds.size > 0) {
    const cardLabelIds = new Set((card.labels ?? []).map((l) => l.id));
    const hasMatch = [...filter.labelIds].some((id) => cardLabelIds.has(id));
    if (!hasMatch) return false;
  }

  // Assignee filter — kartu harus dibuat oleh salah satu user yang dipilih
  if (filter.assigneeIds.size > 0) {
    if (!card.created_by || !filter.assigneeIds.has(card.created_by)) return false;
  }

  return true;
}
