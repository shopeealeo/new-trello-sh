// apps/web/src/lib/firebase/realtime.ts
//
// Wrapper tipis untuk Firebase Realtime Database client SDK. Worker
// menuliskan envelope ke `/events/workspaces/{id}/` dan `/events/boards/{id}/`.
// Frontend hanya mendengarkan — tidak pernah menulis ke path /events.

import { browser } from '$app/environment';
import {
  getDatabase,
  onChildAdded,
  onValue,
  ref,
  type Database,
  type DataSnapshot,
  type Unsubscribe,
} from 'firebase/database';
import { validateRealtimeEventEnvelope, type RealtimeEventEnvelope } from '@new-trello/shared';
import { getFirebaseApp } from './client.js';
import { getFirebaseConfig } from '../config/env.js';

let _database: Database | null = null;

export function getRealtimeDatabase(): Database {
  if (!browser) {
    throw new Error('Firebase Realtime Database hanya boleh dipakai di browser.');
  }
  if (_database) return _database;
  const config = getFirebaseConfig();
  _database = getDatabase(getFirebaseApp(), config.databaseURL);
  return _database;
}

export interface SubscribeResult {
  unsubscribe: Unsubscribe;
}

/**
 * Subscribe ke stream event papan. Callback dipanggil untuk setiap envelope
 * valid yang datang. Envelope yang gagal validasi akan dilempar ke
 * `onInvalid` (bila diberikan) — perilaku default: diam-diam di-skip.
 */
export function subscribeToBoardEvents(
  boardId: string,
  onEvent: (envelope: RealtimeEventEnvelope) => void,
  options: {
    onInvalid?: (raw: unknown, issues: unknown) => void;
    onConnection?: (connected: boolean) => void;
  } = {},
): SubscribeResult {
  const db = getRealtimeDatabase();
  const eventsRef = ref(db, `events/boards/${boardId}`);
  const handler = (snap: DataSnapshot) => deliverSnapshot(snap, onEvent, options.onInvalid);
  const unsubscribeStream = onChildAdded(eventsRef, handler);
  const unsubscribeStatus = subscribeConnectionStatus(db, options.onConnection);
  return {
    unsubscribe: () => {
      unsubscribeStream();
      unsubscribeStatus?.();
    },
  };
}

export function subscribeToWorkspaceEvents(
  workspaceId: string,
  onEvent: (envelope: RealtimeEventEnvelope) => void,
  options: {
    onInvalid?: (raw: unknown, issues: unknown) => void;
    onConnection?: (connected: boolean) => void;
  } = {},
): SubscribeResult {
  const db = getRealtimeDatabase();
  const eventsRef = ref(db, `events/workspaces/${workspaceId}`);
  const handler = (snap: DataSnapshot) => deliverSnapshot(snap, onEvent, options.onInvalid);
  const unsubscribeStream = onChildAdded(eventsRef, handler);
  const unsubscribeStatus = subscribeConnectionStatus(db, options.onConnection);
  return {
    unsubscribe: () => {
      unsubscribeStream();
      unsubscribeStatus?.();
    },
  };
}

function deliverSnapshot(
  snap: DataSnapshot,
  onEvent: (envelope: RealtimeEventEnvelope) => void,
  onInvalid?: (raw: unknown, issues: unknown) => void,
): void {
  const raw = snap.val();
  if (raw === null) return;
  const result = validateRealtimeEventEnvelope(raw);
  if (!result.ok) {
    if (onInvalid) onInvalid(raw, result.issues);
    return;
  }
  onEvent(result.envelope);
}

function subscribeConnectionStatus(
  db: Database,
  onConnection?: (connected: boolean) => void,
): Unsubscribe | null {
  if (!onConnection) return null;
  const connectedRef = ref(db, '.info/connected');
  const unsubscribe = onValue(connectedRef, (snap) => {
    const value = snap.val();
    onConnection(value === true);
  });
  return unsubscribe;
}
