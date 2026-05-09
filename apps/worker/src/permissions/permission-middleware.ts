// apps/worker/src/permissions/permission-middleware.ts
//
// Hono middleware that resolves the internal user, checks a permission, then
// forwards to the handler. Relies on requireFirebaseAuth() being applied
// earlier so `c.get('firebaseUser')` is populated.

import type { Context, MiddlewareHandler } from 'hono';
import { Errors } from '../http/errors.js';
import { isProduction, type Env } from '../env.js';
import type { AuthVariables } from '../auth/auth-middleware.js';
import { one } from '../db/d1.js';
import { hasPermission } from './permission-service.js';
import type {
  PermissionContext,
  PermissionDecision,
  PermissionSubject,
} from './permission-types.js';
import { permissionDeniedError } from './permission-errors.js';
import type { PermissionKeyExpanded } from '@new-trello/shared';

export interface PermissionVariables extends AuthVariables {
  permissionSubject: PermissionSubject;
  permissionDecisions: PermissionDecision[];
}

type GetContextFn = (
  c: Context<{ Bindings: Env; Variables: PermissionVariables }>,
) => PermissionContext | Promise<PermissionContext>;

/** Resolve the Firebase user to an internal users row. Caches on the context
 *  so multiple `requirePermission()` calls in the same request reuse it. */
export async function loadPermissionSubject(
  c: Context<{ Bindings: Env; Variables: PermissionVariables }>,
): Promise<PermissionSubject> {
  const cached = c.get('permissionSubject');
  if (cached) return cached;

  const firebaseUser = c.get('firebaseUser');
  if (!firebaseUser) throw Errors.unauthorized();

  const row = await one<{
    id: string;
    firebase_uid: string | null;
    email: string;
    status: 'active' | 'suspended' | 'deleted';
  }>(
    c.env.DB.prepare(
      `SELECT id, firebase_uid, email, status
         FROM users
        WHERE firebase_uid = ?
           OR (email = ? AND (firebase_uid IS NULL OR firebase_uid = ?))
        LIMIT 1`,
    ).bind(firebaseUser.firebaseUid, firebaseUser.email, firebaseUser.firebaseUid),
  );

  if (!row) throw Errors.sessionNotInitialized();
  if (row.status !== 'active') throw Errors.forbidden('Akun Anda dinonaktifkan.');

  // Master account lookup is cheap and useful downstream.
  const master = await one<{ id: string }>(
    c.env.DB.prepare(
      `SELECT id FROM master_accounts
        WHERE email = ? AND status = 'active' AND revoked_at IS NULL`,
    ).bind(firebaseUser.email),
  );

  const subject: PermissionSubject = {
    user_id: row.id,
    firebase_uid: row.firebase_uid,
    email: row.email,
    status: row.status,
    is_master_account: master !== null,
  };
  c.set('permissionSubject', subject);
  c.set('permissionDecisions', c.get('permissionDecisions') ?? []);
  return subject;
}

export function requirePermission(
  permission: PermissionKeyExpanded,
  getContext?: GetContextFn,
): MiddlewareHandler<{ Bindings: Env; Variables: PermissionVariables }> {
  return async (c, next) => {
    const subject = await loadPermissionSubject(c);
    const context = getContext ? await getContext(c) : {};
    const decision = await hasPermission({
      db: c.env.DB,
      subject,
      permission,
      context,
    });

    const decisions = c.get('permissionDecisions') ?? [];
    decisions.push(decision);
    c.set('permissionDecisions', decisions);

    if (!decision.allowed) {
      throw permissionDeniedError(decision, { includeDebug: !isProduction(c.env) });
    }
    await next();
  };
}
