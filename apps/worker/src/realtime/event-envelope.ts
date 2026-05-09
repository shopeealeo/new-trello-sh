// apps/worker/src/realtime/event-envelope.ts
//
// Membaca dan memvalidasi envelope event yang disimpan di
// `realtime_outbox.event_payload_json`. Publisher memakai fungsi di sini
// sebelum menulis ke Firebase RTDB.

import {
  validateRealtimeEventEnvelope,
  type RealtimeEventEnvelope,
  type RealtimeEnvelopeValidationIssue,
} from '@new-trello/shared';
import { safeJsonParse } from '../utils/json.js';

export type EnvelopeParseResult =
  | { ok: true; envelope: RealtimeEventEnvelope }
  | { ok: false; issues: RealtimeEnvelopeValidationIssue[]; raw: unknown };

export function parseEnvelopeJson(json: string): EnvelopeParseResult {
  const parsed = safeJsonParse<unknown>(json);
  if (parsed === null) {
    return {
      ok: false,
      issues: [{ field: '__json__', message: 'event_payload_json tidak dapat di-parse.' }],
      raw: null,
    };
  }
  const result = validateRealtimeEventEnvelope(parsed);
  if (!result.ok) {
    return { ok: false, issues: result.issues, raw: parsed };
  }
  return { ok: true, envelope: result.envelope };
}

/** Kategorikan issue untuk memilih antara retry ('failed') atau menyerah
 *  permanen ('skipped'). Semua issue saat ini dianggap permanen karena
 *  envelope ditulis oleh Worker sendiri — kalau bentuknya salah, retry tidak
 *  akan memperbaiki. */
export function isEnvelopeErrorPermanent(
  _issues: RealtimeEnvelopeValidationIssue[],
): boolean {
  return true;
}
