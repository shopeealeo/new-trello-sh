// apps/web/src/lib/stores/session-store.ts
//
// Lapisan sesi backend: memoization hasil POST /auth/session, status loading,
// dan error Bahasa Indonesia. Dipakai layout /app untuk memastikan sesi valid
// sebelum render halaman protected.

import { derived, get, writable, type Readable } from 'svelte/store';
import { ApiClientError, createSession } from '../api/index.js';
import { translateApiErrorCode } from '../i18n/errors.js';
import { logoutFirebase } from '../firebase/auth.js';
import type { SessionPayload } from '../api/auth-api.js';
import { authStore } from './auth-store.js';

type BootstrapStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SessionStoreState {
  status: BootstrapStatus;
  session: SessionPayload | null;
  error: { code: string; message: string } | null;
  /** true bila bootstrap sudah pernah selesai minimal sekali. */
  hydrated: boolean;
}

const initialState: SessionStoreState = {
  status: 'idle',
  session: null,
  error: null,
  hydrated: false,
};

function createSessionStore() {
  const inner = writable<SessionStoreState>(initialState);
  let inflight: Promise<SessionPayload | null> | null = null;

  async function run(): Promise<SessionPayload | null> {
    inner.update((s) => ({ ...s, status: 'loading', error: null }));
    try {
      const payload = await createSession(true);
      inner.set({
        status: 'ready',
        session: payload,
        error: null,
        hydrated: true,
      });
      return payload;
    } catch (err) {
      if (err instanceof ApiClientError) {
        inner.set({
          status: 'error',
          session: null,
          error: {
            code: err.code,
            message: err.friendlyMessage ?? translateApiErrorCode(err.code),
          },
          hydrated: true,
        });
      } else {
        inner.set({
          status: 'error',
          session: null,
          error: {
            code: 'UNKNOWN',
            message: translateApiErrorCode('UNKNOWN'),
          },
          hydrated: true,
        });
      }
      return null;
    }
  }

  return {
    subscribe: inner.subscribe,
    async bootstrap(): Promise<SessionPayload | null> {
      if (inflight) return inflight;
      inflight = run().finally(() => {
        inflight = null;
      });
      return inflight;
    },
    /** Paksa refresh sesi dari backend (tanpa re-claim undangan). */
    async refresh(): Promise<SessionPayload | null> {
      inflight = run().finally(() => {
        inflight = null;
      });
      return inflight;
    },
    clear(): void {
      inner.set({ ...initialState, hydrated: true });
    },
    async signOut(): Promise<void> {
      try {
        await logoutFirebase();
      } finally {
        inner.set({ ...initialState, hydrated: true });
        authStore.reset();
      }
    },
    snapshot(): SessionStoreState {
      return get(inner);
    },
  };
}

export const sessionStore = createSessionStore();

export const currentSessionStore: Readable<SessionPayload | null> = derived(
  sessionStore,
  ($s) => $s.session,
);

export const sessionReadyStore: Readable<boolean> = derived(
  sessionStore,
  ($s) => $s.status === 'ready' && $s.session !== null,
);
