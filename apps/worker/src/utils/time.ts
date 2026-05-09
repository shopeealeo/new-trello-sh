// apps/worker/src/utils/time.ts

export function nowMillis(): number {
  return Date.now();
}

/** Returns the 'YYYY-MM' UTC bucket for a given millis timestamp. */
export function retentionMonthFor(millis: number): string {
  const date = new Date(millis);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
