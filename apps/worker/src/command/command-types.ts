// apps/worker/src/command/command-types.ts

export type CommandResultType =
  | 'workspace'
  | 'board'
  | 'list'
  | 'card'
  | 'member'
  | 'action';

export interface CommandResultItem {
  id: string;
  type: CommandResultType;
  title: string;
  subtitle: string | null;
  icon: string;
  deep_link_uri: string | null;
  metadata: Record<string, unknown>;
}

export interface CommandResultGroup {
  type: CommandResultType;
  label: string; // Bahasa Indonesia
  items: CommandResultItem[];
}

export interface CommandSearchResponse {
  groups: CommandResultGroup[];
}
