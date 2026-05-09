// apps/worker/src/realtime/__tests__/firebase-rtdb-client.test.ts
//
// Tes pure untuk buildRtdbPaths — tidak menyentuh jaringan atau service
// account. Tes publisher yang memakai fetch + token ada di outbox-publisher.test.ts.

import { describe, expect, it } from 'vitest';
import type { RealtimeEventEnvelope } from '@new-trello/shared';
import { buildRtdbPaths } from '../firebase-rtdb-client.js';

function envelope(overrides: Partial<RealtimeEventEnvelope> = {}): RealtimeEventEnvelope {
  return {
    schema_version: 1,
    event_id: 'event-1',
    mutation_id: null,
    workspace_id: 'ws-1',
    board_id: 'board-1',
    entity_type: 'card',
    entity_id: 'card-1',
    action: 'created',
    payload: {},
    before: {},
    after: {},
    actor_id: null,
    actor_name: null,
    server_revision: 1,
    server_created_at: 1700000000000,
    deep_link_uri: null,
    ...overrides,
  };
}

describe('buildRtdbPaths', () => {
  it('menulis ke workspace dan board stream untuk event board-level', () => {
    const paths = buildRtdbPaths(envelope());
    expect(paths).toEqual([
      '/events/workspaces/ws-1/event-1',
      '/events/boards/board-1/event-1',
    ]);
  });

  it('menulis hanya ke workspace stream untuk event workspace-level', () => {
    const paths = buildRtdbPaths(envelope({ board_id: null, entity_type: 'workspace' }));
    expect(paths).toEqual(['/events/workspaces/ws-1/event-1']);
  });

  it('tidak menulis ke path apa pun jika workspace_id kosong', () => {
    const paths = buildRtdbPaths(envelope({ workspace_id: '', board_id: null }));
    expect(paths).toEqual([]);
  });
});
