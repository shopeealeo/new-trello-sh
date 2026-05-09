// apps/worker/src/db/d1.ts
//
// Thin wrapper around D1 prepared statements. Keeps `db.prepare(...).bind(...)`
// the single vocabulary for queries and centralises a few ergonomics (typed
// .one/.all/.run, unix-millis helpers).

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { Errors } from '../http/errors.js';

export type DbRow = Record<string, unknown>;

/** Minimal generic bound for query helpers. D1 returns plain JSON, so objects
 *  declared with specific keys automatically satisfy this without needing a
 *  literal `[k: string]: unknown` index signature. */
export type DbResult = object;

export async function one<T extends DbResult = DbRow>(
  stmt: D1PreparedStatement,
): Promise<T | null> {
  try {
    const result = await stmt.first<T>();
    return result ?? null;
  } catch (err) {
    throw Errors.database(err instanceof Error ? err.message : 'query.first');
  }
}

export async function all<T extends DbResult = DbRow>(
  stmt: D1PreparedStatement,
): Promise<T[]> {
  try {
    const result = await stmt.all<T>();
    if (!result.success) {
      throw new Error(result.error ?? 'query.all failed');
    }
    return (result.results ?? []) as T[];
  } catch (err) {
    throw Errors.database(err instanceof Error ? err.message : 'query.all');
  }
}

export async function run(stmt: D1PreparedStatement): Promise<void> {
  try {
    await stmt.run();
  } catch (err) {
    throw Errors.database(err instanceof Error ? err.message : 'query.run');
  }
}

export async function batch(
  db: D1Database,
  stmts: D1PreparedStatement[],
): Promise<void> {
  try {
    const results = await db.batch(stmts);
    for (const r of results) {
      if (!r.success) {
        throw new Error(r.error ?? 'batch step failed');
      }
    }
  } catch (err) {
    throw Errors.database(err instanceof Error ? err.message : 'batch');
  }
}
