// apps/worker/src/http/errors.ts
//
// Typed error classes. All user-facing messages are in Bahasa Indonesia;
// technical details (e.g. validation field) may accompany but must not leak
// sensitive info such as tokens.

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'INVALID_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'EMAIL_NOT_VERIFIED'
  | 'PROVIDER_NOT_ALLOWED'
  | 'NOT_INVITED'
  | 'NOT_FOUND'
  | 'SESSION_NOT_INITIALIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'DATABASE_ERROR'
  | 'CONFLICT'
  | 'BAD_GATEWAY'
  | 'INTERNAL_ERROR';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  unauthorized(): ApiError {
    return new ApiError(401, 'UNAUTHORIZED', 'Sesi login tidak valid.');
  },
  invalidToken(): ApiError {
    return new ApiError(401, 'INVALID_TOKEN', 'Token login tidak valid.');
  },
  tokenExpired(): ApiError {
    return new ApiError(401, 'TOKEN_EXPIRED', 'Token login sudah kedaluwarsa.');
  },
  emailNotVerified(): ApiError {
    return new ApiError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Email Google Anda belum terverifikasi.',
    );
  },
  providerNotAllowed(): ApiError {
    return new ApiError(
      403,
      'PROVIDER_NOT_ALLOWED',
      'Hanya akun Google yang diizinkan untuk masuk.',
    );
  },
  notInvited(): ApiError {
    return new ApiError(
      403,
      'NOT_INVITED',
      'Akun Anda belum diundang ke aplikasi ini.',
    );
  },
  sessionNotInitialized(): ApiError {
    return new ApiError(
      404,
      'SESSION_NOT_INITIALIZED',
      'Sesi belum dibuat. Silakan masuk ulang.',
    );
  },
  forbidden(message = 'Akses ditolak.'): ApiError {
    return new ApiError(403, 'FORBIDDEN', message);
  },
  validation(message: string, details?: unknown): ApiError {
    return new ApiError(400, 'VALIDATION_ERROR', message, details);
  },
  database(detail?: string): ApiError {
    return new ApiError(
      500,
      'DATABASE_ERROR',
      'Terjadi kesalahan pada database.',
      detail ? { detail } : undefined,
    );
  },
  conflict(message = 'Data sudah ada.'): ApiError {
    return new ApiError(409, 'CONFLICT', message);
  },
  badGateway(message = 'Layanan eksternal tidak tersedia.'): ApiError {
    return new ApiError(502, 'BAD_GATEWAY', message);
  },
  internal(detail?: string): ApiError {
    return new ApiError(
      500,
      'INTERNAL_ERROR',
      'Terjadi kesalahan internal.',
      detail ? { detail } : undefined,
    );
  },
};
