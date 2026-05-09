// packages/shared/src/realtime.ts
//
// Kontrak shared untuk Tahap 12: envelope event realtime, enumerasi tipe
// entity + action, dan validator minimal yang dipakai Worker (publisher) dan
// frontend (subscriber) agar keduanya memvalidasi dengan aturan yang sama.

// ---------------------------------------------------------------------------
// Enumerasi
// ---------------------------------------------------------------------------

export const REALTIME_ENTITY_TYPES = [
  'workspace',
  'board',
  'list',
  'card',
  'comment',
  'attachment',
  'member',
  'permission',
  'workspace_member',
  'board_member',
  'workspace_invitation',
  'board_invitation',
  'board_permission',
] as const;
export type RealtimeEntityType = (typeof REALTIME_ENTITY_TYPES)[number];

export const REALTIME_ACTIONS = [
  'created',
  'updated',
  'moved',
  'archived',
  'restored',
  'deleted',
  'commented',
  'permission_changed',
] as const;
export type RealtimeAction = (typeof REALTIME_ACTIONS)[number];

export const REALTIME_PUBLISH_STATUSES = [
  'pending',
  'published',
  'failed',
  'skipped',
] as const;
export type RealtimePublishStatus = (typeof REALTIME_PUBLISH_STATUSES)[number];

export const REALTIME_CONNECTION_STATUSES = [
  'idle',
  'connecting',
  'connected',
  'reconnecting',
  'disconnected',
  'error',
] as const;
export type RealtimeConnectionStatus =
  (typeof REALTIME_CONNECTION_STATUSES)[number];

export const REALTIME_APPLY_RESULTS = [
  'applied',
  'duplicate_event',
  'own_mutation',
  'stale_revision',
  'needs_refetch',
  'unknown_entity',
  'missing_payload',
] as const;
export type RealtimeApplyResult = (typeof REALTIME_APPLY_RESULTS)[number];

// ---------------------------------------------------------------------------
// Envelope
// ---------------------------------------------------------------------------

export interface RealtimeEventPayload {
  [key: string]: unknown;
}

export interface RealtimeEventEnvelope<
  TPayload extends RealtimeEventPayload = RealtimeEventPayload,
> {
  schema_version: 1;
  event_id: string;
  mutation_id: string | null;
  workspace_id: string;
  board_id: string | null;
  entity_type: RealtimeEntityType;
  entity_id: string;
  action: RealtimeAction;
  payload: TPayload;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  actor_id: string | null;
  actor_name: string | null;
  server_revision: number | null;
  /** Unix millis. Disarankan konsisten dengan D1 timestamp.
   *  Publisher mengisi dari `realtime_outbox.created_at`. */
  server_created_at: number;
  /** URI relatif di aplikasi. Tidak boleh absolute/external. */
  deep_link_uri: string | null;
}

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuidish(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length < 8 || value.length > 64) return false;
  return /^[0-9a-f-]{8,64}$/i.test(value);
}

function isRelativeDeepLink(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > 1024) return false;
  // Harus relatif path, tidak boleh absolute URL / scheme / protocol-relative.
  if (value.includes('://')) return false;
  if (value.startsWith('//')) return false;
  return value.startsWith('/');
}

export function isRealtimeEntityType(value: unknown): value is RealtimeEntityType {
  return (
    typeof value === 'string' &&
    (REALTIME_ENTITY_TYPES as readonly string[]).includes(value)
  );
}

export function isRealtimeAction(value: unknown): value is RealtimeAction {
  return (
    typeof value === 'string' &&
    (REALTIME_ACTIONS as readonly string[]).includes(value)
  );
}

/** Cek shape minimal envelope tanpa melemparkan error. */
export function isRealtimeEventEnvelope(
  value: unknown,
): value is RealtimeEventEnvelope {
  if (!isObject(value)) return false;
  if (value.schema_version !== 1) return false;
  if (!isUuidish(value.event_id)) return false;
  if (value.mutation_id !== null && !isUuidish(value.mutation_id)) return false;
  if (typeof value.workspace_id !== 'string' || !isUuidish(value.workspace_id)) {
    return false;
  }
  if (value.board_id !== null && !isUuidish(value.board_id)) return false;
  if (!isRealtimeEntityType(value.entity_type)) return false;
  if (typeof value.entity_id !== 'string' || !isUuidish(value.entity_id)) {
    return false;
  }
  if (!isRealtimeAction(value.action)) return false;
  if (!isObject(value.payload)) return false;
  if (!isObject(value.before)) return false;
  if (!isObject(value.after)) return false;
  if (value.actor_id !== null && typeof value.actor_id !== 'string') return false;
  if (value.actor_name !== null && typeof value.actor_name !== 'string') return false;
  if (
    value.server_revision !== null &&
    (typeof value.server_revision !== 'number' ||
      !Number.isInteger(value.server_revision) ||
      value.server_revision < 0)
  ) {
    return false;
  }
  if (
    typeof value.server_created_at !== 'number' ||
    !Number.isFinite(value.server_created_at) ||
    value.server_created_at <= 0
  ) {
    return false;
  }
  if (value.deep_link_uri !== null && !isRelativeDeepLink(value.deep_link_uri)) {
    return false;
  }
  return true;
}

export interface RealtimeEnvelopeValidationIssue {
  field: string;
  message: string;
}

/** Validasi detail dengan daftar field yang gagal. Dipakai publisher untuk
 *  mencatat penyebab "skipped" pada outbox row. */
export function validateRealtimeEventEnvelope(
  value: unknown,
): { ok: true; envelope: RealtimeEventEnvelope } | { ok: false; issues: RealtimeEnvelopeValidationIssue[] } {
  const issues: RealtimeEnvelopeValidationIssue[] = [];

  if (!isObject(value)) {
    return {
      ok: false,
      issues: [{ field: '__root__', message: 'Envelope harus berupa objek JSON.' }],
    };
  }
  const obj = value as Record<string, unknown>;

  if (obj.schema_version !== 1) {
    issues.push({ field: 'schema_version', message: 'Harus bernilai 1.' });
  }
  if (!isUuidish(obj.event_id)) {
    issues.push({ field: 'event_id', message: 'event_id tidak valid.' });
  }
  if (obj.mutation_id !== null && !isUuidish(obj.mutation_id)) {
    issues.push({ field: 'mutation_id', message: 'mutation_id tidak valid.' });
  }
  if (typeof obj.workspace_id !== 'string' || !isUuidish(obj.workspace_id)) {
    issues.push({ field: 'workspace_id', message: 'workspace_id wajib ada.' });
  }
  if (obj.board_id !== null && !isUuidish(obj.board_id)) {
    issues.push({ field: 'board_id', message: 'board_id tidak valid.' });
  }
  if (!isRealtimeEntityType(obj.entity_type)) {
    issues.push({ field: 'entity_type', message: 'entity_type tidak dikenal.' });
  }
  if (typeof obj.entity_id !== 'string' || !isUuidish(obj.entity_id)) {
    issues.push({ field: 'entity_id', message: 'entity_id wajib ada.' });
  }
  if (!isRealtimeAction(obj.action)) {
    issues.push({ field: 'action', message: 'action tidak dikenal.' });
  }
  if (!isObject(obj.payload)) {
    issues.push({ field: 'payload', message: 'payload harus objek.' });
  }
  if (!isObject(obj.before)) {
    issues.push({ field: 'before', message: 'before harus objek.' });
  }
  if (!isObject(obj.after)) {
    issues.push({ field: 'after', message: 'after harus objek.' });
  }
  if (obj.actor_id !== null && typeof obj.actor_id !== 'string') {
    issues.push({ field: 'actor_id', message: 'actor_id tidak valid.' });
  }
  if (obj.actor_name !== null && typeof obj.actor_name !== 'string') {
    issues.push({ field: 'actor_name', message: 'actor_name tidak valid.' });
  }
  if (
    obj.server_revision !== null &&
    (typeof obj.server_revision !== 'number' ||
      !Number.isInteger(obj.server_revision) ||
      (obj.server_revision as number) < 0)
  ) {
    issues.push({
      field: 'server_revision',
      message: 'server_revision harus integer non-negatif atau null.',
    });
  }
  if (
    typeof obj.server_created_at !== 'number' ||
    !Number.isFinite(obj.server_created_at) ||
    (obj.server_created_at as number) <= 0
  ) {
    issues.push({
      field: 'server_created_at',
      message: 'server_created_at harus unix millis positif.',
    });
  }
  if (obj.deep_link_uri !== null && !isRelativeDeepLink(obj.deep_link_uri)) {
    issues.push({
      field: 'deep_link_uri',
      message: 'deep_link_uri harus URI relatif diawali "/".',
    });
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, envelope: value as unknown as RealtimeEventEnvelope };
}

// ---------------------------------------------------------------------------
// Helpers untuk frontend
// ---------------------------------------------------------------------------

export function isKanbanRealtimeEvent(
  envelope: RealtimeEventEnvelope,
): boolean {
  return envelope.entity_type === 'list' || envelope.entity_type === 'card';
}

/** True bila envelope berasal dari mutation yang masih dikenal oleh klien
 *  lokal (untuk diabaikan agar tidak double-apply). */
export function isOwnMutationEvent(
  envelope: RealtimeEventEnvelope,
  knownMutationIds: ReadonlySet<string>,
): boolean {
  return (
    envelope.mutation_id !== null && knownMutationIds.has(envelope.mutation_id)
  );
}
