// apps/web/src/lib/api/label-api.ts
//
// Frontend API client for label operations.

import { apiGet, apiPost, apiPatch, apiDelete } from './client.js';

export interface LabelRow {
  id: string;
  workspace_id: string;
  board_id: string;
  name: string;
  color: string;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface CardLabelRow {
  id: string;
  card_id: string;
  label_id: string;
  attached_by: string | null;
  attached_at: number;
}

export function listBoardLabels(boardId: string): Promise<LabelRow[]> {
  return apiGet<LabelRow[]>(`/boards/${boardId}/labels`);
}

export function createBoardLabel(
  boardId: string,
  params: { id: string; name: string; color: string; workspace_id: string },
): Promise<LabelRow> {
  return apiPost<LabelRow>(`/boards/${boardId}/labels`, params);
}

export function updateLabel(
  labelId: string,
  patch: { name?: string; color?: string },
): Promise<LabelRow> {
  return apiPatch<LabelRow>(`/labels/${labelId}`, patch);
}

export function deleteLabelApi(labelId: string): Promise<{ deleted: boolean }> {
  return apiDelete<{ deleted: boolean }>(`/labels/${labelId}`);
}

export function listCardLabels(cardId: string): Promise<(LabelRow & { card_label_id: string })[]> {
  return apiGet<(LabelRow & { card_label_id: string })[]>(`/cards/${cardId}/labels`);
}

export function attachLabel(cardId: string, labelId: string): Promise<CardLabelRow> {
  return apiPost<CardLabelRow>(`/cards/${cardId}/labels`, { label_id: labelId });
}

export function detachLabel(cardId: string, labelId: string): Promise<{ detached: boolean }> {
  return apiDelete<{ detached: boolean }>(`/cards/${cardId}/labels/${labelId}`);
}
