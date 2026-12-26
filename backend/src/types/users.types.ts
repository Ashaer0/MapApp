// The team's accounts (table "admins") and what each role may do.

export const ROLES = ['writer', 'editor', 'admin'] as const; // from the fewest rights to the most
export type Role = (typeof ROLES)[number];

// True if this role has at least the rights of `min` (an admin can do what an editor can…)
export function hasRole(role: Role, min: Role): boolean {
  return ROLES.indexOf(role) >= ROLES.indexOf(min);
}

// One account as the Users tab sees it (never the password)
export interface User {
  id: number;
  username: string;
  display_name: string | null;
  role: Role;
  disabled: boolean;
  created_at: string;
  last_login_at: string | null;
}

// What the server needs to check a token on every request
export interface UserAuth {
  id: number;
  username: string;
  role: Role;
  disabled: boolean;
  token_version: number;
}
