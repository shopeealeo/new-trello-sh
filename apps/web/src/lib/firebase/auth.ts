// apps/web/src/lib/firebase/auth.ts
//
// Pembungkus Firebase Auth: sign-in Google (popup + fallback redirect),
// refresh token, dan logout. Semua dipakai oleh auth-store + API client.

import { browser } from '$app/environment';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirebaseAuth, getGoogleProvider } from './client.js';
import { translateFirebaseAuthCode } from '../i18n/errors.js';

const POPUP_UNSUPPORTED_ERRORS = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
]);

export interface FirebaseAuthError extends Error {
  code?: string;
  friendlyMessage: string;
}

function toFriendlyError(err: unknown): FirebaseAuthError {
  const base = err instanceof Error ? err : new Error(String(err));
  const code =
    typeof (err as { code?: unknown }).code === 'string'
      ? ((err as { code?: string }).code as string)
      : undefined;
  const friendly: FirebaseAuthError = Object.assign(base, {
    code,
    friendlyMessage: translateFirebaseAuthCode(code),
  });
  return friendly;
}

/** Observer resmi Firebase — dipanggil oleh auth-store. */
export function subscribeAuthState(
  callback: (user: User | null) => void,
): () => void {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, callback);
}

/**
 * Selesaikan redirect flow (bila user kembali dari halaman Google). Aman untuk
 * dipanggil di setiap mount — return null bila tidak ada redirect result.
 */
export async function handleRedirectResultIfNeeded(): Promise<User | null> {
  if (!browser) return null;
  const auth = getFirebaseAuth();
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/**
 * Masuk dengan Google. Coba popup; jika browser/env tidak mendukung (iOS Safari
 * strict, popup blocker), fallback ke redirect.
 */
export async function signInWithGoogle(): Promise<User | null> {
  if (!browser) return null;
  const auth = getFirebaseAuth();
  const provider = getGoogleProvider();
  try {
    const credential = await signInWithPopup(auth, provider);
    return credential.user;
  } catch (err) {
    const friendly = toFriendlyError(err);
    if (friendly.code && POPUP_UNSUPPORTED_ERRORS.has(friendly.code)) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw friendly;
  }
}

export async function logoutFirebase(): Promise<void> {
  if (!browser) return;
  const auth = getFirebaseAuth();
  try {
    await signOut(auth);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Ambil ID token terbaru (refresh bila diperlukan). */
export async function getFreshIdToken(
  forceRefresh = false,
): Promise<string | null> {
  if (!browser) return null;
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch (err) {
    throw toFriendlyError(err);
  }
}
