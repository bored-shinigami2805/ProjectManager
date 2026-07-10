export type Role = "owner" | "editor" | "viewer";

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface BoardSummary {
  id: string;
  title: string;
  ownerId: string;
  role: Role;
  memberCount: number;
  createdAt: string;
}

export interface BoardMember {
  userId: string;
  role: Role;
  name: string;
  email: string;
}

export interface BoardDetail {
  id: string;
  title: string;
  ownerId: string;
  createdAt: string;
  role: Role;
  members: BoardMember[];
}

export interface List {
  id: string;
  title: string;
  position: number;
}

export interface ChecklistItem {
  text: string;
  done: boolean;
}

export interface Card {
  id: string;
  listId: string;
  title: string;
  description: string;
  dueDate: string | null;
  labels: string[];
  checklist: ChecklistItem[];
  position: number;
}

export interface Activity {
  id: string;
  actor: string;
  verb: string;
  targetType: string;
  meta: Record<string, string>;
  createdAt: string;
}

/** Whether a role may mutate board contents. Mirrors the server; the server is
 * still the enforcer, this only hides controls a viewer cannot use. */
export function canEdit(role: Role): boolean {
  return role === "owner" || role === "editor";
}
