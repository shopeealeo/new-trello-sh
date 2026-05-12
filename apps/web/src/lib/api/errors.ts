// apps/web/src/lib/api/errors.ts
//
// ApiClientError membungkus baik error transport (network) maupun error
// struktural `{ok:false, error:{code, message}}` yang dibalikkan Worker.

import { translateApiErrorCode, errorStrings } from '../i18n/errors.js';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly friendlyMessage: string;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    if (params.details !== undefined) {
      this.details = params.details;
    }
    this.friendlyMessage =
      params.message ?? translateApiErrorCode(params.code);
  }

  /** True bila error disebabkan sesi tidak valid/tidak ada. */
  get isSessionInvalid(): boolean {
    return (
      this.status === 401 ||
      this.code === 'UNAUTHORIZED' ||
      this.code === 'INVALID_TOKEN' ||
      this.code === 'TOKEN_EXPIRED' ||
      this.code === 'SESSION_NOT_INITIALIZED'
    );
  }

  /** True bila akun tidak diundang (harus diarahkan ke /not-invited). */
  get isNotInvited(): boolean {
    return this.code === 'NOT_INVITED';
  }
}

export function createNetworkError(cause: unknown): ApiClientError {
  return new ApiClientError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: errorStrings.network,
    details: cause instanceof Error ? cause.message : undefined,
  });
}

export function createDecodeError(): ApiClientError {
  return new ApiClientError({
    status: 0,
    code: 'DECODE_ERROR',
    message: errorStrings.generic,
  });
}
