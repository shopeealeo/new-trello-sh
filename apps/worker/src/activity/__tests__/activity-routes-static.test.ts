// apps/worker/src/activity/__tests__/activity-routes-static.test.ts

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
function readWorker(rel: string): string {
  return fs.readFileSync(path.join(here, '..', rel), 'utf8');
}

describe('activity routes static guards', () => {
  const src = readWorker('../routes/activity.ts');
  const querySrc = readWorker('activity-query-service.ts');

  it('route memakai requirePermission untuk setiap scope', () => {
    expect(src).toContain("requirePermission('workspace.view'");
    expect(src).toContain("requirePermission('board.view'");
    expect(src).toContain("requirePermission('card.view'");
  });

  it('query service tidak memakai interpolasi string pada SQL', () => {
    expect(querySrc).not.toMatch(/db\.prepare\s*\(\s*`[^`]*\$\{/);
  });

  it('tidak ada DELETE pada activity_logs (audit trail)', () => {
    expect(querySrc).not.toMatch(/DELETE\s+FROM\s+activity_logs/i);
    expect(src).not.toMatch(/DELETE\s+FROM\s+activity_logs/i);
  });

  it('limit dan cursor menempel sebagai bind parameter', () => {
    expect(querySrc).toContain('LIMIT ?');
    expect(querySrc).toContain("a.summary LIKE ?");
  });
});
