// apps/web/src/lib/stores/auth-store.ts
//
// Svelte store yang merefleksikan state Firebase Auth client (bukan sesi backend).
// Store "session" di session-store.ts menambahkan lapisan sesi backend + daftar
// workspace/board yang visible.

import { derived, writable, type Readable } from 'svelte/store';
import { browser } from '$app/environment';
import type { User } from 'firebase/auth';
import {
  handleRedirectResultIfNeeded,
  subscribeAuthState,
  type FirebaseAuthError,
} from '../firebase/auth.js';

interface FirebaseProfileSnapshot {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoUrl: string | null;
}

export interface AuthStoreState {
  /** true bila observer Firebase sudah menyala dan memberi nilai awal. */
  ready: boolean;
  /** Profil ringkas user Firebase (null bila belum login). */
  firebaseUser: FirebaseProfileSnapshot | null;
  /** Loading tambahan untuk proses sign-in manual (popup/redirect). */
  signingIn: boolean;
  /** Error sign-in terakhir (untuk ditampilkan di halaman /login). */
  error: FirebaseAuthError | null;
}

const initialState: AuthStoreState = {
  ready: false,
  firebaseUser: null,
  signingIn: false,
  error: null,
};

function snapshot(user: User | null): FirebaseProfileSnapshot | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: user.displayName,
    photoUrl: user.photoURL,
  };
}

function createAuthStore() {
  const inner = writable<AuthStoreState>(initialState);
  let unsubscribeFirebase: (() => void) | null = null;
  let started = false;

  function ensureStarted(): void {
    if (!browser || started) return;
    started = true;
    // Sambut redirect result (misal fallback masuk via redirect). Kita tidak
    // perlu menunggu — observer akan memancing state saat credential masuk.
    handleRedirectResultIfNeeded().catch((err: FirebaseAuthError) => {
      inner.update((s) => ({ ...s, error: err }));
    });
    unsubscribeFirebase = subscribeAuthState((user) => {
      inner.update((s) => ({
        ...s,
        ready: true,
        firebaseUser: snapshot(user),
      }));
    });
  }

  return {
    subscribe: (run: (value: AuthStoreState) => void, invalidate?: () => void) => {
      ensureStarted();
      return inner.subscribe(run, invalidate);
    },
    setSigningIn(value: boolean): void {
      inner.update((s) => ({ ...s, signingIn: value }));
    },
    setError(err: FirebaseAuthError | null): void {
      inner.update((s) => ({ ...s, error: err }));
    },
    reset(): void {
      inner.update((s) => ({ ...s, signingIn: false, error: null }));
    },
    teardown(): void {
      unsubscribeFirebase?.();
      unsubscribeFirebase = null;
      started = false;
      inner.set(initialState);
    },
  };
}

export const authStore = createAuthStore();

export const firebaseUserStore: Readable<FirebaseProfileSnapshot | null> = derived(
  authStore,
  ($s) => $s.firebaseUser,
);

export const authReadyStore: Readable<boolean> = derived(
  authStore,
  ($s) => $s.ready,
);
