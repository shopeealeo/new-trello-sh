// packages/shared/src/types/list-preferences.ts

export interface UserListPreferenceRow {
  id: string;
  user_id: string;
  list_id: string;
  is_collapsed: 0 | 1;
  created_at: number;
  updated_at: number;
}
