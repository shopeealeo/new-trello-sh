// apps/worker/src/utils/ids.ts

/** Create a UUID v4. Worker runtime exposes crypto.randomUUID() natively. */
export function createId(): string {
  return crypto.randomUUID();
}
