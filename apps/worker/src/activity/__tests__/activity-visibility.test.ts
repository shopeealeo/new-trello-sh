// apps/worker/src/activity/__tests__/activity-visibility.test.ts

import { describe, expect, it } from 'vitest';
import {
  allowedCategories,
  allowedVisibilityScopes,
  deriveActivityViewerContext,
  shouldExposeSnapshotJson,
} from '../activity-visibility-service.js';
import { sanitizeDeepLink } from '../activity-format-service.js';

describe('activity visibility', () => {
  it('workspace member can see safe scopes but not system_only', () => {
    const ctx = deriveActivityViewerContext({
      workspaceRole: 'member',
      boardRole: null,
      canViewAuditLog: false,
    });
    const scopes = allowedVisibilityScopes(ctx);
    expect(scopes).toContain('board_members');
    expect(scopes).toContain('workspace_members');
    expect(scopes).toContain('external_visible');
    expect(scopes).not.toContain('system_only');
    expect(scopes).not.toContain('internal');
  });

  it('external_client only sees external_visible scope', () => {
    const ctx = deriveActivityViewerContext({
      workspaceRole: 'limited_guest',
      boardRole: 'external_client',
      canViewAuditLog: false,
    });
    const scopes = allowedVisibilityScopes(ctx);
    expect(scopes).toEqual(['external_visible']);
  });

  it('audit user can see system_only and internal', () => {
    const ctx = deriveActivityViewerContext({
      workspaceRole: 'admin',
      boardRole: null,
      canViewAuditLog: true,
    });
    const scopes = allowedVisibilityScopes(ctx);
    expect(scopes).toContain('system_only');
    expect(scopes).toContain('internal');
  });

  it('external_client excludes deletions dan structure_changes', () => {
    const ctx = deriveActivityViewerContext({
      workspaceRole: 'limited_guest',
      boardRole: 'external_client',
      canViewAuditLog: false,
    });
    const cats = allowedCategories(ctx);
    expect(cats).not.toContain('deletions');
    expect(cats).not.toContain('structure_changes');
    expect(cats).not.toContain('permissions');
    expect(cats).not.toContain('system');
  });

  it('non-audit user tidak dapat melihat before/after sensitive', () => {
    const ctx = deriveActivityViewerContext({
      workspaceRole: 'member',
      boardRole: null,
      canViewAuditLog: false,
    });
    expect(
      shouldExposeSnapshotJson(ctx, 'board.permission.overridden', 'board_members'),
    ).toBe(false);
    expect(
      shouldExposeSnapshotJson(ctx, 'comment.deleted', 'board_members'),
    ).toBe(false);
    expect(
      shouldExposeSnapshotJson(ctx, 'card.updated', 'board_members'),
    ).toBe(true);
  });

  it('sanitizeDeepLink menolak URL absolut', () => {
    expect(sanitizeDeepLink('https://evil.com/x')).toBeNull();
    expect(sanitizeDeepLink('//evil.com/x')).toBeNull();
    expect(sanitizeDeepLink('javascript:alert(1)')).toBeNull();
    expect(sanitizeDeepLink('/app/workspaces/a/boards/b')).toBe(
      '/app/workspaces/a/boards/b',
    );
    expect(sanitizeDeepLink(null)).toBeNull();
    expect(sanitizeDeepLink('')).toBeNull();
  });
});
