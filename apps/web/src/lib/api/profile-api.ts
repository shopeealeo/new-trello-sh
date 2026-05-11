// apps/web/src/lib/api/profile-api.ts
//
// Profil pengguna (ubah nama + upload avatar). Avatar dipipa ke ImgBB lalu
// ImageKit oleh Worker secara sync — frontend cukup kirim multipart biasa.

import { apiDelete, apiPatch, apiUpload, createMutationId } from './client.js';

export interface ProfileUser {
  id: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
}

export interface ProfileUpdateResponse {
  user: ProfileUser;
  message: string;
}

/** Ubah nama tampilan. */
export function updateOwnDisplayName(
  displayName: string,
): Promise<ProfileUpdateResponse> {
  return apiPatch<ProfileUpdateResponse>('/profile', {
    mutation_id: createMutationId(),
    display_name: displayName,
  });
}

/** Unggah avatar (JPG/PNG/WebP, max 2 MB). */
export function uploadAvatar(file: File): Promise<ProfileUpdateResponse> {
  const form = new FormData();
  form.append('file', file);
  return apiUpload<ProfileUpdateResponse>('/profile/avatar', form);
}

/** Hapus avatar (kembali ke inisial). */
export function deleteAvatar(): Promise<ProfileUpdateResponse> {
  return apiDelete<ProfileUpdateResponse>('/profile/avatar');
}
