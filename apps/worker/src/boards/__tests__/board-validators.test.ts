// apps/worker/src/boards/__tests__/board-validators.test.ts

import { describe, expect, it } from 'vitest';
import {
  isBoardApplicablePermission,
  validateAcceptBoardInvitationRequest,
  validateBoardLifecycleInput,
  validateBoardPermissionOverrideRequest,
  validateCreateBoardInvitationRequest,
  validateCreateBoardRequest,
  validateDeleteBoardPermissionOverrideRequest,
  validateRemoveBoardMemberRequest,
  validateRevokeBoardInvitationRequest,
  validateUpdateBoardMemberRequest,
  validateUpdateBoardRequest,
  ValidationError,
} from '@new-trello/shared';

const UUID_A = '00000000-0000-4000-8000-000000000001';
const UUID_B = '00000000-0000-4000-8000-000000000002';

describe('validateCreateBoardRequest', () => {
  it('accepts valid input', () => {
    const out = validateCreateBoardRequest({
      id: UUID_A, mutation_id: UUID_B,
      name: 'Papan Baru', description: 'deskripsi',
      visibility: 'workspace',
    });
    expect(out.name).toBe('Papan Baru');
    expect(out.visibility).toBe('workspace');
    expect(out.position).toBeNull();
  });

  it('rejects unknown visibility', () => {
    expect(() => validateCreateBoardRequest({
      id: UUID_A, mutation_id: UUID_B, name: 'x', visibility: 'public',
    })).toThrow(ValidationError);
  });

  it('requires name', () => {
    expect(() => validateCreateBoardRequest({
      id: UUID_A, mutation_id: UUID_B, visibility: 'workspace',
    })).toThrow(ValidationError);
  });
});

describe('validateUpdateBoardRequest', () => {
  it('rejects empty update', () => {
    expect(() => validateUpdateBoardRequest({
      mutation_id: UUID_A, expected_revision: 1,
    })).toThrow(ValidationError);
  });

  it('accepts visibility-only update', () => {
    const out = validateUpdateBoardRequest({
      mutation_id: UUID_A, expected_revision: 2, visibility: 'private',
    });
    expect(out.visibility).toBe('private');
  });
});

describe('validateBoardLifecycleInput', () => {
  it('requires integer expected_revision', () => {
    expect(() => validateBoardLifecycleInput({
      mutation_id: UUID_A, expected_revision: 1.5,
    })).toThrow(ValidationError);
  });
});

describe('validateCreateBoardInvitationRequest', () => {
  it('accepts valid input', () => {
    const out = validateCreateBoardInvitationRequest({
      id: UUID_A, mutation_id: UUID_B,
      email: 'ALICE@example.com', role: 'editor', permissions_json: null,
    });
    expect(out.email).toBe('alice@example.com');
    expect(out.expires_in_days).toBe(7);
  });

  it('rejects unknown role', () => {
    expect(() => validateCreateBoardInvitationRequest({
      id: UUID_A, mutation_id: UUID_B, email: 'x@y.com',
      role: 'owner', permissions_json: null,
    })).toThrow(ValidationError);
  });

  it('rejects permissions_json with unknown key', () => {
    expect(() => validateCreateBoardInvitationRequest({
      id: UUID_A, mutation_id: UUID_B, email: 'x@y.com',
      role: 'editor',
      permissions_json: { 'foo.bar': 'allow' },
    })).toThrow(ValidationError);
  });

  it('accepts permissions_json with valid key/value', () => {
    const out = validateCreateBoardInvitationRequest({
      id: UUID_A, mutation_id: UUID_B, email: 'x@y.com',
      role: 'editor',
      permissions_json: { 'card.create': 'allow' },
    });
    expect(out.permissions_json).toContain('card.create');
  });

  it('rejects permissions_json with non allow/deny value', () => {
    expect(() => validateCreateBoardInvitationRequest({
      id: UUID_A, mutation_id: UUID_B, email: 'x@y.com',
      role: 'editor',
      permissions_json: { 'card.create': 'maybe' },
    })).toThrow(ValidationError);
  });
});

describe('validateRevokeBoardInvitationRequest', () => {
  it('requires mutation_id', () => {
    expect(() => validateRevokeBoardInvitationRequest({})).toThrow(ValidationError);
  });
});

describe('validateAcceptBoardInvitationRequest', () => {
  it('requires mutation_id', () => {
    expect(() => validateAcceptBoardInvitationRequest({})).toThrow(ValidationError);
  });
});

describe('validateUpdateBoardMemberRequest', () => {
  it('accepts valid input', () => {
    const out = validateUpdateBoardMemberRequest({
      mutation_id: UUID_A, role: 'commenter', permissions_json: null,
    });
    expect(out.role).toBe('commenter');
  });
});

describe('validateRemoveBoardMemberRequest', () => {
  it('requires mutation_id', () => {
    expect(() => validateRemoveBoardMemberRequest({})).toThrow(ValidationError);
  });
});

describe('validateBoardPermissionOverrideRequest', () => {
  it('accepts valid allow', () => {
    const out = validateBoardPermissionOverrideRequest({
      mutation_id: UUID_A, effect: 'allow', reason: 'butuh akses khusus',
    });
    expect(out.effect).toBe('allow');
    expect(out.reason).toBe('butuh akses khusus');
  });

  it('rejects unknown effect', () => {
    expect(() => validateBoardPermissionOverrideRequest({
      mutation_id: UUID_A, effect: 'maybe',
    })).toThrow(ValidationError);
  });
});

describe('validateDeleteBoardPermissionOverrideRequest', () => {
  it('requires mutation_id', () => {
    expect(() => validateDeleteBoardPermissionOverrideRequest({})).toThrow(ValidationError);
  });
});

describe('isBoardApplicablePermission', () => {
  it('accepts board-applicable keys', () => {
    expect(isBoardApplicablePermission('card.move')).toBe(true);
    expect(isBoardApplicablePermission('board.update')).toBe(true);
    expect(isBoardApplicablePermission('comment.create')).toBe(true);
    expect(isBoardApplicablePermission('media.attachment.view')).toBe(true);
    expect(isBoardApplicablePermission('chat.room.view')).toBe(true);
  });

  it('rejects workspace-scoped keys', () => {
    expect(isBoardApplicablePermission('workspace.view')).toBe(false);
    expect(isBoardApplicablePermission('workspace.invite_member')).toBe(false);
  });

  it('rejects backup/purge/system keys', () => {
    expect(isBoardApplicablePermission('backup.create')).toBe(false);
    expect(isBoardApplicablePermission('purge.run')).toBe(false);
    expect(isBoardApplicablePermission('system.cron_run')).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(isBoardApplicablePermission('foo.bar')).toBe(false);
  });
});
