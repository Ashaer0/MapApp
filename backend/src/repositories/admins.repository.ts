import { db } from '../config/db';
import type { Role, User, UserAuth } from '../types/users.types';

export interface AdminRow extends UserAuth {
  password_hash: string;
}

const USER_COLUMNS = 'id, username, display_name, role, disabled, created_at, last_login_at';

// Usernames are compared without caring about capitals: "Adnan" and "adnan" are the same account
export async function findByUsername(username: string): Promise<AdminRow | null> {
  const { rows } = await db.query<AdminRow>(
    'SELECT id, username, password_hash, role, disabled, token_version FROM admins WHERE lower(username) = lower($1) ORDER BY id LIMIT 1',
    [username],
  );
  return rows[0] ?? null;
}

export async function findAuthById(id: number): Promise<UserAuth | null> {
  const { rows } = await db.query<UserAuth>('SELECT id, username, role, disabled, token_version FROM admins WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function findPasswordHash(id: number): Promise<string | null> {
  const { rows } = await db.query<{ password_hash: string }>('SELECT password_hash FROM admins WHERE id = $1', [id]);
  return rows[0]?.password_hash ?? null;
}

export async function findAll(): Promise<User[]> {
  const { rows } = await db.query<User>(`SELECT ${USER_COLUMNS} FROM admins ORDER BY lower(username)`);
  return rows;
}

export async function findById(id: number): Promise<User | null> {
  const { rows } = await db.query<User>(`SELECT ${USER_COLUMNS} FROM admins WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

// How many admins can still log in (the last one may not be removed, switched off or demoted)
export async function countActiveAdmins(): Promise<number> {
  const { rows } = await db.query<{ n: string }>("SELECT count(*) AS n FROM admins WHERE role = 'admin' AND NOT disabled");
  return Number(rows[0].n);
}

// RETURNING id gives back the new id (MySQL had result.insertId)
export async function insert(username: string, passwordHash: string, role: Role = 'admin', displayName: string | null = null): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO admins (username, password_hash, role, display_name) VALUES ($1, $2, $3, $4) RETURNING id',
    [username, passwordHash, role, displayName],
  );
  return rows[0].id;
}

// Role, name, on/off. Switching someone off also ends their sessions (token_version + 1).
export async function update(id: number, fields: { role: Role; displayName: string | null; disabled: boolean }): Promise<void> {
  await db.query(
    `UPDATE admins
        SET role = $1, display_name = $2,
            token_version = token_version + CASE WHEN $3 AND NOT disabled THEN 1 ELSE 0 END,
            disabled = $3
      WHERE id = $4`,
    [fields.role, fields.displayName, fields.disabled, id],
  );
}

// A new password ends every session of this user (the tokens made before stop working)
export async function setPassword(id: number, passwordHash: string): Promise<void> {
  await db.query('UPDATE admins SET password_hash = $1, token_version = token_version + 1 WHERE id = $2', [passwordHash, id]);
}

export async function endSessions(id: number): Promise<void> {
  await db.query('UPDATE admins SET token_version = token_version + 1 WHERE id = $1', [id]);
}

export async function touchLogin(id: number): Promise<void> {
  await db.query('UPDATE admins SET last_login_at = now() WHERE id = $1', [id]);
}

export async function deleteById(id: number): Promise<number> {
  const result = await db.query('DELETE FROM admins WHERE id = $1', [id]);
  return result.rowCount ?? 0;
}
