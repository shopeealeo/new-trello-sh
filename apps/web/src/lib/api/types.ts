// apps/web/src/lib/api/types.ts
//
// Shape kontrak dengan Worker (lihat apps/worker/src/http/response.ts).

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiEnvelope<T> = ApiSuccess<T> | ApiFailure;

/** Opsi untuk setiap call (override Authorization, timeout, mutation_id, dll). */
export interface ApiCallOptions {
  /**
   * Kirim Bearer token Firebase ID. Default true.
   * Dipakai false hanya untuk endpoint publik yang langka.
   */
  authenticated?: boolean;
  /** Abort signal eksternal untuk membatalkan request. */
  signal?: AbortSignal;
  /** Header tambahan (mis. X-Request-Id). */
  headers?: Record<string, string>;
  /** Override query string. */
  query?: Record<string, string | number | boolean | undefined | null>;
}
