// apps/web/src/lib/firebase/client.ts
//
// Firebase Auth client singleton. Hanya untuk browser; dipanggil setelah mount
// supaya tidak pernah di-evaluate saat SSR (Firebase Web SDK butuh window).

import { browser } from '$app/environment';
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirebaseConfig } from '../config/env.js';

let _app: FirebaseApp | null = null;
let _auth: Auth | null = null;
let _provider: GoogleAuthProvider | null = null;
let _persistencePromise: Promise<void> | null = null;

/** Pastikan kita hanya membuat instance Firebase satu kali di browser. */
export function getFirebaseApp(): FirebaseApp {
  if (!browser) {
    throw new Error(
      'Firebase hanya boleh diinisialisasi di browser. Hindari memanggil dari kode server.',
    );
  }
  if (_app) return _app;
  const existing = getApps();
  if (existing.length > 0) {
    _app = existing[0] ?? null;
    if (_app) return _app;
  }
  _app = initializeApp(getFirebaseConfig());
  return _app;
}

export function getFirebaseAuth(): Auth {
  if (_auth) return _auth;
  _auth = getAuth(getFirebaseApp());
  // Fire-and-forget: simpan session di IndexedDB supaya persist across tab.
  if (!_persistencePromise) {
    _persistencePromise = setPersistence(_auth, browserLocalPersistence).catch(
      (err) => {
        console.warn('[firebase] gagal set persistence:', err);
      },
    );
  }
  return _auth;
}

export function getGoogleProvider(): GoogleAuthProvider {
  if (_provider) return _provider;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  _provider = provider;
  return provider;
}
