// packages/shared/src/validators/comment.ts

import { COMMENT_VISIBILITY_SCOPES, type CommentVisibilityScope } from '../enums.js';
import { assertInEnum, assertString, assertUuid, ValidationError } from './common.js';

const MAX_COMMENT_BODY = 5_000;

export interface CreateCommentInput {
  id: string;
  mutation_id: string;
  body: string;
  visibility_scope: CommentVisibilityScope;
}

export function validateCreateCommentInput(input: unknown): CreateCommentInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data komentar tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertString(obj.body, 'body', { min: 1, max: MAX_COMMENT_BODY });

  let visibility: CommentVisibilityScope = 'board_members';
  if (obj.visibility_scope !== undefined && obj.visibility_scope !== null) {
    assertInEnum(
      obj.visibility_scope,
      COMMENT_VISIBILITY_SCOPES,
      'visibility_scope',
    );
    visibility = obj.visibility_scope as CommentVisibilityScope;
  }

  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    body: (obj.body as string).trim(),
    visibility_scope: visibility,
  };
}

export interface UpdateCommentInput {
  mutation_id: string;
  expected_revision: number;
  body: string;
  visibility_scope?: CommentVisibilityScope;
}

export function validateUpdateCommentInput(input: unknown): UpdateCommentInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data komentar tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  if (
    typeof obj.expected_revision !== 'number' ||
    !Number.isInteger(obj.expected_revision) ||
    obj.expected_revision < 0
  ) {
    throw new ValidationError(
      'expected_revision harus integer non-negatif.',
      'expected_revision',
    );
  }
  assertString(obj.body, 'body', { min: 1, max: MAX_COMMENT_BODY });
  const out: UpdateCommentInput = {
    mutation_id: obj.mutation_id as string,
    expected_revision: obj.expected_revision,
    body: (obj.body as string).trim(),
  };
  if (obj.visibility_scope !== undefined && obj.visibility_scope !== null) {
    assertInEnum(
      obj.visibility_scope,
      COMMENT_VISIBILITY_SCOPES,
      'visibility_scope',
    );
    out.visibility_scope = obj.visibility_scope as CommentVisibilityScope;
  }
  return out;
}

export interface DeleteCommentInput {
  mutation_id: string;
  expected_revision: number;
}

export function validateDeleteCommentInput(input: unknown): DeleteCommentInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  if (
    typeof obj.expected_revision !== 'number' ||
    !Number.isInteger(obj.expected_revision) ||
    obj.expected_revision < 0
  ) {
    throw new ValidationError(
      'expected_revision harus integer non-negatif.',
      'expected_revision',
    );
  }
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision: obj.expected_revision,
  };
}

export const COMMENT_BODY_MAX = MAX_COMMENT_BODY;
