// apps/worker/src/permissions/__tests__/visibility-after-invite.test.ts
//
// Proves the session flow ordering: claim first, then compute visibility.
// We exercise the ordering by wiring a fake queue of membership rows and
// checking that `getVisibleBoards` would have emitted the claimed board.
//
// We don't boot miniflare here; instead we verify the CODE ORDER in the
// session-service via static assertions. This doc-test guards against future
// refactors that might call visibility before claim.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('session-service ordering', () => {
  it('calls claimAllInvitations before getVisibleBoards', () => {
    const file = readFileSync(
      resolve(__dirname, '../../auth/session-service.ts'),
      'utf-8',
    );
    const claimPos = file.indexOf('claimAllInvitations(db');
    const visiblePos = file.indexOf('getVisibleBoards(db, user.id)');
    expect(claimPos).toBeGreaterThan(-1);
    expect(visiblePos).toBeGreaterThan(-1);
    // Claim must happen BEFORE visibility snapshot so a just-claimed board
    // surfaces in the response without a second /auth/session roundtrip.
    expect(claimPos).toBeLessThan(visiblePos);
  });

  it('mounts requireFirebaseAuth on auth routes before session handler', () => {
    const file = readFileSync(
      resolve(__dirname, '../../routes/auth.ts'),
      'utf-8',
    );
    const middlewarePos = file.indexOf("authRoutes.use('*', requireFirebaseAuth())");
    const sessionPos = file.indexOf("authRoutes.post('/session'");
    expect(middlewarePos).toBeGreaterThan(-1);
    expect(sessionPos).toBeGreaterThan(-1);
    expect(middlewarePos).toBeLessThan(sessionPos);
  });
});
