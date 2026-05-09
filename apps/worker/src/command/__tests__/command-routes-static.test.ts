// apps/worker/src/command/__tests__/command-routes-static.test.ts

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
function readWorker(rel: string): string {
  return fs.readFileSync(path.join(here, '..', rel), 'utf8');
}

describe('command center static guards', () => {
  const routeSrc = readWorker('../routes/command-center.ts');
  const serviceSrc = readWorker('command-search-service.ts');

  it('route memakai requireFirebaseAuth', () => {
    expect(routeSrc).toContain('requireFirebaseAuth()');
  });

  it('service memakai visibility services untuk permission scope', () => {
    expect(serviceSrc).toContain('getVisibleWorkspaces');
    expect(serviceSrc).toContain('getVisibleBoards');
  });

  it('tidak ada destructive action', () => {
    expect(routeSrc.toLowerCase()).not.toContain('delete');
    expect(routeSrc.toLowerCase()).not.toContain('archive');
    expect(routeSrc.toLowerCase()).not.toContain('remove');
  });

  it('SQL LIKE memakai parameter bind + ESCAPE', () => {
    expect(serviceSrc).toContain("LIKE ? ESCAPE '\\\\'");
  });

  it('deep_link_uri relatif saja (diawali /app)', () => {
    const matches = serviceSrc.match(/deep_link_uri:\s*[`'"][^'"`]+[`'"]/g) ?? [];
    for (const m of matches) {
      expect(m).toContain('/app');
      expect(m).not.toContain('http://');
      expect(m).not.toContain('https://');
    }
  });
});
