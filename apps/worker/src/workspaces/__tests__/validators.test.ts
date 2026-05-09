// apps/worker/src/workspaces/__tests__/validators.test.ts
//
// Guards on the shared validators used by Tahap 7 routes.

import { describe, expect, it } from 'vitest';
import {
  validateCreateWorkspaceInvitationRequest,
  validateCreateWorkspaceRequest,
  validateRevokeInvitationRequest,
  validateUpdateWorkspaceMemberRequest,
  validateUpdateWorkspaceRequest,
  validateWorkspaceLifecycleInput,
  validateAcceptInvitationRequest,
  ValidationError,
} from '@new-trello/shared';

const UUID_A = '00000000-0000-4000-8000-000000000001';
const UUID_B = '00000000-0000-4000-8000-000000000002';

describe('validateCreateWorkspaceRequest', () => {
  it('accepts valid input', () => {
    const out = validateCreateWorkspaceRequest({
      id: UUID_A,
      mutation_id: UUID_B,
      name: 'Tim Desain',
      description: ' ringkasan ',
    });
    expect(out.name).toBe('Tim Desain');
    expect(out.description).toBe('ringkasan');
  });

  it('rejects short name', () => {
    expect(() =>
      validateCreateWorkspaceRequest({
        id: UUID_A,
        mutation_id: UUID_B,
        name: 'a',
      }),
    ).toThrow(ValidationError);
  });

  it('rejects missing mutation_id', () => {
    expect(() =>
      validateCreateWorkspaceRequest({
        id: UUID_A,
        name: 'valid name',
      }),
    ).toThrow(ValidationError);
  });
});

describe('validateUpdateWorkspaceRequest', () => {
  it('accepts partial updates', () => {
    const out = validateUpdateWorkspaceRequest({
      mutation_id: UUID_A,
      name: 'Nama Baru',
      expected_revision: 3,
    });
    expect(out.name).toBe('Nama Baru');
    expect(out.expected_revision).toBe(3);
  });

  it('rejects empty update', () => {
    expect(() =>
      validateUpdateWorkspaceRequest({
        mutation_id: UUID_A,
        expected_revision: 1,
      }),
    ).toThrow(ValidationError);
  });

  it('allows clearing description with null', () => {
    const out = validateUpdateWorkspaceRequest({
      mutation_id: UUID_A,
      description: null,
      expected_revision: 2,
    });
    expect(out.description).toBeNull();
  });
});

describe('validateWorkspaceLifecycleInput', () => {
  it('requires integer expected_revision', () => {
    expect(() =>
      validateWorkspaceLifecycleInput({
        mutation_id: UUID_A,
        expected_revision: 1.5,
      }),
    ).toThrow(ValidationError);
  });

  it('accepts integer revision', () => {
    const out = validateWorkspaceLifecycleInput({
      mutation_id: UUID_A,
      expected_revision: 4,
    });
    expect(out.expected_revision).toBe(4);
  });
});

describe('validateCreateWorkspaceInvitationRequest', () => {
  it('accepts standard role', () => {
    const out = validateCreateWorkspaceInvitationRequest({
      id: UUID_A,
      mutation_id: UUID_B,
      email: 'ALICE@Example.com',
      role: 'member',
      access_scope: 'full_workspace',
      expires_in_days: 7,
    });
    expect(out.email).toBe('alice@example.com');
    expect(out.role).toBe('member');
  });

  it('rejects owner role via invitation', () => {
    expect(() =>
      validateCreateWorkspaceInvitationRequest({
        id: UUID_A,
        mutation_id: UUID_B,
        email: 'x@y.com',
        role: 'owner',
        access_scope: 'full_workspace',
      }),
    ).toThrow(ValidationError);
  });

  it('rejects limited_guest + full_workspace combination', () => {
    expect(() =>
      validateCreateWorkspaceInvitationRequest({
        id: UUID_A,
        mutation_id: UUID_B,
        email: 'x@y.com',
        role: 'limited_guest',
        access_scope: 'full_workspace',
      }),
    ).toThrow(ValidationError);
  });

  it('rejects expires_in_days out of range', () => {
    expect(() =>
      validateCreateWorkspaceInvitationRequest({
        id: UUID_A,
        mutation_id: UUID_B,
        email: 'x@y.com',
        role: 'member',
        access_scope: 'full_workspace',
        expires_in_days: 999,
      }),
    ).toThrow(ValidationError);
  });

  it('defaults expires_in_days to 7', () => {
    const out = validateCreateWorkspaceInvitationRequest({
      id: UUID_A,
      mutation_id: UUID_B,
      email: 'x@y.com',
      role: 'viewer',
      access_scope: 'full_workspace',
    });
    expect(out.expires_in_days).toBe(7);
  });
});

describe('validateRevokeInvitationRequest', () => {
  it('requires mutation_id uuid', () => {
    expect(() =>
      validateRevokeInvitationRequest({ mutation_id: 'not-a-uuid' }),
    ).toThrow(ValidationError);
  });
  it('accepts valid mutation_id', () => {
    expect(validateRevokeInvitationRequest({ mutation_id: UUID_A })).toEqual({
      mutation_id: UUID_A,
    });
  });
});

describe('validateAcceptInvitationRequest', () => {
  it('requires mutation_id', () => {
    expect(() =>
      validateAcceptInvitationRequest({}),
    ).toThrow(ValidationError);
  });
});

describe('validateUpdateWorkspaceMemberRequest', () => {
  it('accepts valid input', () => {
    const out = validateUpdateWorkspaceMemberRequest({
      mutation_id: UUID_A,
      role: 'admin',
      access_scope: 'full_workspace',
    });
    expect(out.role).toBe('admin');
  });

  it('rejects limited_guest + full_workspace', () => {
    expect(() =>
      validateUpdateWorkspaceMemberRequest({
        mutation_id: UUID_A,
        role: 'limited_guest',
        access_scope: 'full_workspace',
      }),
    ).toThrow(ValidationError);
  });
});
