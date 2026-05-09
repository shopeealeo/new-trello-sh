// packages/shared/src/types/workspace.ts

import type { InvitationStatus, AccessScope, WorkspaceRole } from '../enums.js';

export interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface WorkspaceInvitationRow {
  id: string;
  workspace_id: string;
  email: string;
  role: Exclude<WorkspaceRole, 'owner'>;
  access_scope: AccessScope;
  token_hash: string;
  status: InvitationStatus;
  invited_by: string;
  accepted_by: string | null;
  expires_at: number;
  created_at: number;
  updated_at: number;
  accepted_at: number | null;
  revoked_at: number | null;
  revoked_by: string | null;
  server_revision: number;
}
