// apps/web/src/lib/stores/kanban-realtime-apply.ts
//
// Fungsi murni untuk meng-apply envelope realtime ke `KanbanSnapshot` lokal.
// Dipisah dari `kanban-store.ts` supaya mudah ditest tanpa menyentuh store.
//
// Return value:
//   - { status: 'applied', snapshot } → state diperbarui.
//   - { status: 'duplicate_event' | 'own_mutation' | 'stale_revision' }  → tidak ada perubahan.
//   - { status: 'needs_refetch', reason } → caller harus memanggil refetch.
//   - { status: 'unknown_entity' | 'missing_payload' } → tidak ada perubahan, diagnostic.

import {
  sortByPosition,
  type RealtimeApplyResult,
  type RealtimeEventEnvelope,
} from '@new-trello/shared';
import type {
  CardPriority,
  CardStatus,
  KanbanCardRow,
  KanbanListWithCards,
  KanbanSnapshot,
} from '../api/board-api.js';

export interface ApplyResult {
  status: RealtimeApplyResult;
  snapshot?: KanbanSnapshot;
  reason?: string;
}

const APPLIED: RealtimeApplyResult = 'applied';
const DUPLICATE: RealtimeApplyResult = 'duplicate_event';
const OWN_MUTATION: RealtimeApplyResult = 'own_mutation';
const STALE: RealtimeApplyResult = 'stale_revision';
const NEEDS_REFETCH: RealtimeApplyResult = 'needs_refetch';
const UNKNOWN_ENTITY: RealtimeApplyResult = 'unknown_entity';
const MISSING_PAYLOAD: RealtimeApplyResult = 'missing_payload';

interface ApplyContext {
  processedEventIds: ReadonlySet<string>;
  knownMutationIds: ReadonlySet<string>;
}

function cloneSnapshot(snapshot: KanbanSnapshot): KanbanSnapshot {
  return {
    board: { ...snapshot.board },
    lists: snapshot.lists.map((l) => ({
      ...l,
      cards: l.cards.map((c) => ({ ...c })),
    })),
  };
}

function sortCards(cards: KanbanCardRow[]): KanbanCardRow[] {
  return sortByPosition(cards as unknown as { position: string }[]) as unknown as KanbanCardRow[];
}

function sortLists(lists: KanbanListWithCards[]): KanbanListWithCards[] {
  return sortByPosition(lists as unknown as { position: string }[]) as unknown as KanbanListWithCards[];
}

function isListEntity(envelope: RealtimeEventEnvelope): boolean {
  return envelope.entity_type === 'list';
}

function isCardEntity(envelope: RealtimeEventEnvelope): boolean {
  return envelope.entity_type === 'card';
}

/** Cek apakah envelope.server_revision lebih baru dari revision lokal. */
function isNewerRevision(
  localRevision: number | undefined,
  incoming: number | null,
): boolean {
  if (incoming === null) return true; // non-revisioned (misal deleted tanpa rev). Let caller decide.
  if (typeof localRevision !== 'number') return true;
  return incoming > localRevision;
}

/** Apply event list ke snapshot. */
function applyListEvent(
  envelope: RealtimeEventEnvelope,
  snapshot: KanbanSnapshot,
): ApplyResult {
  const target = { ...snapshot, lists: [...snapshot.lists] };
  const existingIndex = target.lists.findIndex((l) => l.id === envelope.entity_id);
  const existing = existingIndex >= 0 ? target.lists[existingIndex] : undefined;

  switch (envelope.action) {
    case 'created': {
      if (existing) {
        return { status: APPLIED, snapshot: target };
      }
      const after = envelope.after as Partial<KanbanListWithCards>;
      if (!after.name || !after.position) {
        return { status: NEEDS_REFETCH, reason: 'list.created payload tidak lengkap' };
      }
      const list: KanbanListWithCards = {
        id: envelope.entity_id,
        workspace_id: envelope.workspace_id,
        board_id: envelope.board_id ?? snapshot.board.id,
        name: String(after.name),
        position: String(after.position),
        created_by: envelope.actor_id ?? '',
        created_at: envelope.server_created_at,
        updated_at: envelope.server_created_at,
        archived_at: null,
        deleted_at: null,
        server_revision: envelope.server_revision ?? 1,
        is_collapsed: false,
        card_count: 0,
        cards: [],
      };
      target.lists = sortLists([...target.lists, list]);
      return { status: APPLIED, snapshot: target };
    }
    case 'updated': {
      if (!existing) {
        return { status: NEEDS_REFETCH, reason: 'list.updated untuk entity tidak dikenal' };
      }
      if (!isNewerRevision(existing.server_revision, envelope.server_revision)) {
        return { status: STALE };
      }
      const after = envelope.after as Partial<KanbanListWithCards>;
      const nextList: KanbanListWithCards = {
        ...existing,
        name: typeof after.name === 'string' ? after.name : existing.name,
        server_revision: envelope.server_revision ?? existing.server_revision,
        updated_at: envelope.server_created_at,
      };
      target.lists = [
        ...target.lists.slice(0, existingIndex),
        nextList,
        ...target.lists.slice(existingIndex + 1),
      ];
      return { status: APPLIED, snapshot: target };
    }
    case 'moved': {
      if (!existing) {
        return { status: NEEDS_REFETCH, reason: 'list.moved untuk entity tidak dikenal' };
      }
      if (!isNewerRevision(existing.server_revision, envelope.server_revision)) {
        return { status: STALE };
      }
      const after = envelope.after as Partial<KanbanListWithCards>;
      if (!after.position || typeof after.position !== 'string') {
        return { status: NEEDS_REFETCH, reason: 'list.moved tanpa position' };
      }
      const nextList: KanbanListWithCards = {
        ...existing,
        position: after.position,
        server_revision: envelope.server_revision ?? existing.server_revision,
        updated_at: envelope.server_created_at,
      };
      const newLists = [
        ...target.lists.slice(0, existingIndex),
        nextList,
        ...target.lists.slice(existingIndex + 1),
      ];
      target.lists = sortLists(newLists);
      return { status: APPLIED, snapshot: target };
    }
    case 'archived':
    case 'deleted': {
      if (!existing) {
        return { status: APPLIED, snapshot: target };
      }
      target.lists = target.lists.filter((l) => l.id !== envelope.entity_id);
      return { status: APPLIED, snapshot: target };
    }
    case 'restored': {
      if (existing) {
        // Sudah ada: update revision saja.
        const nextList: KanbanListWithCards = {
          ...existing,
          archived_at: null,
          server_revision: envelope.server_revision ?? existing.server_revision,
          updated_at: envelope.server_created_at,
        };
        target.lists = [
          ...target.lists.slice(0, existingIndex),
          nextList,
          ...target.lists.slice(existingIndex + 1),
        ];
        return { status: APPLIED, snapshot: target };
      }
      // Kalau list direstore namun lokal belum punya, refetch agar aman.
      return { status: NEEDS_REFETCH, reason: 'list.restored untuk entity tidak dikenal' };
    }
    default:
      return { status: UNKNOWN_ENTITY };
  }
}

function findCardInSnapshot(
  snapshot: KanbanSnapshot,
  cardId: string,
): { listIndex: number; cardIndex: number; card: KanbanCardRow } | null {
  for (let i = 0; i < snapshot.lists.length; i += 1) {
    const list = snapshot.lists[i]!;
    const idx = list.cards.findIndex((c) => c.id === cardId);
    if (idx >= 0) {
      return { listIndex: i, cardIndex: idx, card: list.cards[idx]! };
    }
  }
  return null;
}

function replaceCardInList(
  snapshot: KanbanSnapshot,
  listId: string,
  updater: (cards: KanbanCardRow[]) => KanbanCardRow[],
): KanbanSnapshot {
  return {
    ...snapshot,
    lists: snapshot.lists.map((l) =>
      l.id === listId
        ? { ...l, cards: updater(l.cards), card_count: updater(l.cards).length }
        : l,
    ),
  };
}

function applyCardEvent(
  envelope: RealtimeEventEnvelope,
  snapshot: KanbanSnapshot,
): ApplyResult {
  const existing = findCardInSnapshot(snapshot, envelope.entity_id);

  switch (envelope.action) {
    case 'created': {
      if (existing) {
        return { status: APPLIED, snapshot };
      }
      const after = envelope.after as Partial<KanbanCardRow>;
      const listId = (envelope.payload?.list_id as string | undefined) ?? after.list_id;
      if (!listId || !after.title || !after.position) {
        return { status: NEEDS_REFETCH, reason: 'card.created payload tidak lengkap' };
      }
      const target = snapshot.lists.find((l) => l.id === listId);
      if (!target) {
        return { status: NEEDS_REFETCH, reason: 'card.created list target tidak dikenal' };
      }
      const card: KanbanCardRow = {
        id: envelope.entity_id,
        workspace_id: envelope.workspace_id,
        board_id: envelope.board_id ?? snapshot.board.id,
        list_id: listId,
        title: String(after.title),
        description: typeof after.description === 'string' ? after.description : null,
        position: String(after.position),
        status: 'active' as CardStatus,
        priority: (after.priority as CardPriority | null) ?? null,
        due_at: typeof after.due_at === 'number' ? after.due_at : null,
        completed_at: null,
        created_by: envelope.actor_id ?? '',
        created_at: envelope.server_created_at,
        updated_at: envelope.server_created_at,
        archived_at: null,
        deleted_at: null,
        server_revision: envelope.server_revision ?? 1,
      };
      const next = replaceCardInList(snapshot, listId, (cards) =>
        sortCards([...cards.filter((c) => c.id !== card.id), card]),
      );
      return { status: APPLIED, snapshot: next };
    }
    case 'updated': {
      if (!existing) {
        return { status: NEEDS_REFETCH, reason: 'card.updated entity tidak dikenal' };
      }
      if (!isNewerRevision(existing.card.server_revision, envelope.server_revision)) {
        return { status: STALE };
      }
      const after = envelope.after as Partial<KanbanCardRow>;
      const next = cloneSnapshot(snapshot);
      const list = next.lists[existing.listIndex]!;
      const merged: KanbanCardRow = {
        ...existing.card,
        title: typeof after.title === 'string' ? after.title : existing.card.title,
        description:
          after.description === undefined
            ? existing.card.description
            : (after.description as string | null),
        priority:
          after.priority === undefined
            ? existing.card.priority
            : (after.priority as CardPriority | null),
        due_at:
          after.due_at === undefined ? existing.card.due_at : (after.due_at as number | null),
        server_revision: envelope.server_revision ?? existing.card.server_revision,
        updated_at: envelope.server_created_at,
      };
      list.cards = [
        ...list.cards.slice(0, existing.cardIndex),
        merged,
        ...list.cards.slice(existing.cardIndex + 1),
      ];
      return { status: APPLIED, snapshot: next };
    }
    case 'moved': {
      if (!existing) {
        return { status: NEEDS_REFETCH, reason: 'card.moved entity tidak dikenal' };
      }
      if (!isNewerRevision(existing.card.server_revision, envelope.server_revision)) {
        return { status: STALE };
      }
      const after = envelope.after as Partial<KanbanCardRow>;
      const toListId = (envelope.payload?.to_list_id as string | undefined) ?? after.list_id;
      const toPosition =
        (envelope.payload?.to_position as string | undefined) ?? after.position;
      if (!toListId || !toPosition) {
        return { status: NEEDS_REFETCH, reason: 'card.moved tanpa target list/position' };
      }
      const targetList = snapshot.lists.find((l) => l.id === toListId);
      if (!targetList) {
        return { status: NEEDS_REFETCH, reason: 'card.moved target list tidak dikenal' };
      }
      const sourceList = snapshot.lists[existing.listIndex]!;
      const movedCard: KanbanCardRow = {
        ...existing.card,
        list_id: toListId,
        position: String(toPosition),
        server_revision: envelope.server_revision ?? existing.card.server_revision,
        updated_at: envelope.server_created_at,
      };
      const next: KanbanSnapshot = {
        ...snapshot,
        lists: snapshot.lists.map((l) => {
          if (l.id === sourceList.id) {
            const cards = l.cards.filter((c) => c.id !== envelope.entity_id);
            return { ...l, cards, card_count: cards.length };
          }
          if (l.id === toListId) {
            const cards = sortCards([
              ...l.cards.filter((c) => c.id !== envelope.entity_id),
              movedCard,
            ]);
            return { ...l, cards, card_count: cards.length };
          }
          return l;
        }),
      };
      return { status: APPLIED, snapshot: next };
    }
    case 'archived':
    case 'deleted': {
      if (!existing) {
        return { status: APPLIED, snapshot };
      }
      const next: KanbanSnapshot = {
        ...snapshot,
        lists: snapshot.lists.map((l) => {
          const hadCard = l.cards.some((c) => c.id === envelope.entity_id);
          if (!hadCard) return l;
          const cards = l.cards.filter((c) => c.id !== envelope.entity_id);
          return { ...l, cards, card_count: cards.length };
        }),
      };
      return { status: APPLIED, snapshot: next };
    }
    case 'restored': {
      if (existing) {
        if (!isNewerRevision(existing.card.server_revision, envelope.server_revision)) {
          return { status: STALE };
        }
        const next = cloneSnapshot(snapshot);
        const list = next.lists[existing.listIndex]!;
        list.cards = list.cards.map((c) =>
          c.id === envelope.entity_id
            ? {
                ...c,
                archived_at: null,
                status: 'active' as CardStatus,
                server_revision: envelope.server_revision ?? c.server_revision,
                updated_at: envelope.server_created_at,
              }
            : c,
        );
        return { status: APPLIED, snapshot: next };
      }
      return { status: NEEDS_REFETCH, reason: 'card.restored tidak dikenal lokal' };
    }
    default:
      return { status: UNKNOWN_ENTITY };
  }
}

export function applyRemoteEnvelope(
  envelope: RealtimeEventEnvelope,
  snapshot: KanbanSnapshot,
  context: ApplyContext,
): ApplyResult {
  if (context.processedEventIds.has(envelope.event_id)) {
    return { status: DUPLICATE };
  }
  if (
    envelope.mutation_id !== null &&
    context.knownMutationIds.has(envelope.mutation_id)
  ) {
    return { status: OWN_MUTATION };
  }
  if (envelope.workspace_id !== snapshot.board.workspace_id) {
    return { status: UNKNOWN_ENTITY };
  }
  // Event board-level harus cocok dengan board aktif.
  if (envelope.board_id !== null && envelope.board_id !== snapshot.board.id) {
    return { status: UNKNOWN_ENTITY };
  }

  if (isListEntity(envelope)) {
    return applyListEvent(envelope, snapshot);
  }
  if (isCardEntity(envelope)) {
    return applyCardEvent(envelope, snapshot);
  }
  // Entity lain (board/workspace/member/...) tidak mengubah snapshot Kanban
  // Tahap 12; biarkan realtime-store yang menangani (refresh session bila
  // perlu).
  return { status: UNKNOWN_ENTITY };
}

export const REALTIME_APPLY_STATUS = {
  APPLIED,
  DUPLICATE,
  OWN_MUTATION,
  STALE,
  NEEDS_REFETCH,
  UNKNOWN_ENTITY,
  MISSING_PAYLOAD,
} as const;

export { MISSING_PAYLOAD };
