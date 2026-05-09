// apps/worker/src/realtime/__tests__/event-envelope.test.ts

import { describe, expect, it } from 'vitest';
import {
  isRealtimeEventEnvelope,
  validateRealtimeEventEnvelope,
} from '@new-trello/shared';
import { parseEnvelopeJson } from '../event-envelope.js';

const EVENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MUTATION_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const WORKSPACE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BOARD_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ENTITY_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function buildEnvelope(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: 1,
    event_id: EVENT_ID,
    mutation_id: MUTATION_ID,
    workspace_id: WORKSPACE_ID,
    board_id: BOARD_ID,
    entity_type: 'card',
    entity_id: ENTITY_ID,
    action: 'moved',
    payload: { to_list_id: 'list-1' },
    before: { position: 'a' },
    after: { position: 'a1' },
    actor_id: 'actor-1',
    actor_name: 'Andi',
    server_revision: 3,
    server_created_at: 1_700_000_000_000,
    deep_link_uri: `/w/${WORKSPACE_ID}/b/${BOARD_ID}?card=${ENTITY_ID}`,
    ...overrides,
  };
}

describe('realtime envelope validator', () => {
  it('menerima envelope valid', () => {
    const envelope = buildEnvelope();
    expect(isRealtimeEventEnvelope(envelope)).toBe(true);
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(true);
  });

  it('menolak envelope tanpa event_id', () => {
    const envelope = buildEnvelope({ event_id: '' });
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(false);
  });

  it('menolak envelope tanpa workspace_id', () => {
    const envelope = buildEnvelope({ workspace_id: '' });
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(false);
  });

  it('menerima envelope workspace-level (board_id null)', () => {
    const envelope = buildEnvelope({ board_id: null, entity_type: 'workspace', action: 'updated' });
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(true);
  });

  it('menolak deep_link_uri absolute URL', () => {
    const envelope = buildEnvelope({ deep_link_uri: 'https://example.com/evil' });
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(false);
  });

  it('menolak entity_type di luar whitelist', () => {
    const envelope = buildEnvelope({ entity_type: 'secret' });
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(false);
  });

  it('menerima mutation_id null', () => {
    const envelope = buildEnvelope({ mutation_id: null });
    const result = validateRealtimeEventEnvelope(envelope);
    expect(result.ok).toBe(true);
  });

  it('parseEnvelopeJson membaca JSON valid', () => {
    const envelope = buildEnvelope();
    const result = parseEnvelopeJson(JSON.stringify(envelope));
    expect(result.ok).toBe(true);
  });

  it('parseEnvelopeJson menolak JSON rusak', () => {
    const result = parseEnvelopeJson('{ not json');
    expect(result.ok).toBe(false);
  });
});
