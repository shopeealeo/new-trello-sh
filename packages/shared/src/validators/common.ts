// packages/shared/src/validators/common.ts
//
// NOTE ON LIBRARY CHOICE:
// zod is the planned validator library (see .kiro/steering/tech-stack.md) but
// it is NOT installed yet. To keep Tahap 4 dependency-free, these validators
// are tiny hand-rolled pure functions. They throw `ValidationError` on failure
// so callers can branch on a single error type.
//
// Once zod is installed (Tahap 5), these can be wrapped with z.custom refiners
// or replaced piecemeal without touching call sites that import from this
// module (keep the function signatures stable).

export class ValidationError extends Error {
  readonly code = 'validation_failed';
  readonly field: string | undefined;
  constructor(message: string, field?: string) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

/** RFC 4122 v4 UUID, case-insensitive. */
const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Accepts any RFC 4122 UUID version (looser, used where we do not require v4). */
const UUID_ANY_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Pragmatic email shape; deeper validation happens client-side in the
 *  browser and server-side via the Firebase ID token claim. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertUuid(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !UUID_ANY_RE.test(value)) {
    throw new ValidationError(
      `Nilai untuk ${field} harus berupa UUID yang valid.`,
      field,
    );
  }
}

export function assertUuidV4(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !UUID_V4_RE.test(value)) {
    throw new ValidationError(
      `Nilai untuk ${field} harus berupa UUID v4.`,
      field,
    );
  }
}

export function assertEmail(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !EMAIL_RE.test(value)) {
    throw new ValidationError('Format email tidak valid.', field);
  }
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function assertString(
  value: unknown,
  field: string,
  opts: { min?: number; max?: number } = {},
): asserts value is string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} harus berupa teks.`, field);
  }
  if (opts.min !== undefined && value.length < opts.min) {
    throw new ValidationError(
      `${field} minimal ${opts.min} karakter.`,
      field,
    );
  }
  if (opts.max !== undefined && value.length > opts.max) {
    throw new ValidationError(
      `${field} maksimal ${opts.max} karakter.`,
      field,
    );
  }
}

export function assertInEnum<T extends readonly string[]>(
  value: unknown,
  enumValues: T,
  field: string,
): asserts value is T[number] {
  if (typeof value !== 'string' || !enumValues.includes(value as T[number])) {
    throw new ValidationError(
      `Nilai untuk ${field} tidak valid. Pilihan yang diperbolehkan: ${enumValues.join(', ')}.`,
      field,
    );
  }
}

export function assertUnixMillis(
  value: unknown,
  field: string,
): asserts value is number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    !Number.isInteger(value)
  ) {
    throw new ValidationError(
      `${field} harus berupa unix millis (integer non-negatif).`,
      field,
    );
  }
}

export function assertRetentionMonth(
  value: unknown,
  field: string,
): asserts value is string {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new ValidationError(
      `${field} harus dalam format YYYY-MM.`,
      field,
    );
  }
}
