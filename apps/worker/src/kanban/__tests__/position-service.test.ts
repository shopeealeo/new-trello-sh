// apps/worker/src/kanban/__tests__/position-service.test.ts
//
// Pure tests untuk utility posisi di packages/shared/position.ts. Tidak butuh
// D1 — hanya memvalidasi invariants lexicographic.

import { describe, expect, it } from 'vitest';
import {
  getInitialPosition,
  getPositionAfter,
  getPositionBefore,
  getPositionBetween,
  isValidPosition,
  needsPositionRebalance,
  rebalancePositions,
  sortByPosition,
  computePositionForIndex,
} from '@new-trello/shared';

describe('position utility', () => {
  it('has a deterministic initial position', () => {
    const a = getInitialPosition();
    const b = getInitialPosition();
    expect(a).toBe(b);
    expect(isValidPosition(a)).toBe(true);
  });

  it('getPositionAfter menghasilkan posisi yang lebih besar', () => {
    const base = getInitialPosition();
    const next = getPositionAfter(base);
    expect(next > base).toBe(true);
  });

  it('getPositionBefore menghasilkan posisi yang lebih kecil', () => {
    const base = getInitialPosition();
    const before = getPositionBefore(base);
    expect(before < base).toBe(true);
  });

  it('getPositionBetween sisip di antara dua posisi', () => {
    const a = getInitialPosition();
    const b = getPositionAfter(a);
    const mid = getPositionBetween(a, b);
    expect(mid > a).toBe(true);
    expect(mid < b).toBe(true);
  });

  it('sorting stabil berdasarkan posisi', () => {
    const seed = getInitialPosition();
    const p1 = seed;
    const p2 = getPositionAfter(p1);
    const p3 = getPositionAfter(p2);
    const items = [
      { id: 'c', position: p3 },
      { id: 'a', position: p1 },
      { id: 'b', position: p2 },
    ];
    const sorted = sortByPosition(items).map((x) => x.id);
    expect(sorted).toEqual(['a', 'b', 'c']);
  });

  it('repeated insert between two positions tidak menghasilkan duplikasi', () => {
    let a = getInitialPosition();
    let b = getPositionAfter(a);
    const seen = new Set<string>([a, b]);
    for (let i = 0; i < 20; i += 1) {
      const mid = getPositionBetween(a, b);
      expect(seen.has(mid)).toBe(false);
      expect(mid > a && mid < b).toBe(true);
      seen.add(mid);
      // Drive the midpoint further by shifting either endpoint.
      if (i % 2 === 0) b = mid;
      else a = mid;
    }
  });

  it('getPositionBetween dengan null di salah satu sisi jatuh ke after/before', () => {
    const base = getInitialPosition();
    const after = getPositionBetween(base, null);
    expect(after > base).toBe(true);
    const before = getPositionBetween(null, base);
    expect(before < base).toBe(true);
  });

  it('getPositionBetween gagal bila prev >= next', () => {
    expect(() => getPositionBetween('m', 'm')).toThrow();
    expect(() => getPositionBetween('n', 'm')).toThrow();
  });

  it('rebalancePositions menyebar posisi secara merata', () => {
    const items = [
      { id: '1', position: getInitialPosition() },
      { id: '2', position: getPositionAfter(getInitialPosition()) },
      { id: '3', position: getPositionAfter(getPositionAfter(getInitialPosition())) },
    ];
    const balanced = rebalancePositions(items);
    expect(balanced).toHaveLength(3);
    expect(balanced[0]!.position < balanced[1]!.position).toBe(true);
    expect(balanced[1]!.position < balanced[2]!.position).toBe(true);
    expect(needsPositionRebalance(balanced)).toBe(false);
  });

  it('computePositionForIndex append di akhir', () => {
    const a = getInitialPosition();
    const b = getPositionAfter(a);
    const arr = [
      { id: '1', position: a },
      { id: '2', position: b },
    ];
    const appended = computePositionForIndex(arr, 2);
    expect(appended > b).toBe(true);
  });

  it('computePositionForIndex sisip di antara', () => {
    const a = getInitialPosition();
    const b = getPositionAfter(a);
    const arr = [
      { id: '1', position: a },
      { id: '2', position: b },
    ];
    const inBetween = computePositionForIndex(arr, 1);
    expect(inBetween > a && inBetween < b).toBe(true);
  });
});
