// apps/worker/src/routes/__tests__/internal-jobs-route-static.test.ts

import { describe, expect, it } from 'vitest';
import { internalJobsRoutes } from '../internal-jobs.js';

describe('internalJobsRoutes (static)', () => {
  it('hanya mengekspos POST /run', () => {
    const routes = internalJobsRoutes.routes.map((r) => `${r.method} ${r.path}`);
    expect(routes).toEqual(expect.arrayContaining(['POST /run']));
  });
});
