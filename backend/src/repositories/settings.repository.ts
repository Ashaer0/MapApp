import { db } from '../config/db';

// One setting of the site (site_settings), e.g. 'email'. null = not saved yet.
export async function findSetting<T>(key: string): Promise<{ value: T; updated_at: string; updated_by: string | null } | null> {
  const { rows } = await db.query(
    `SELECT s.value, s.updated_at, a.username AS updated_by
       FROM site_settings s LEFT JOIN admins a ON a.id = s.updated_by
      WHERE s.key = $1`,
    [key],
  );
  return rows[0] ?? null;
}

export async function saveSetting(key: string, value: unknown, adminId: number): Promise<void> {
  await db.query(
    `INSERT INTO site_settings (key, value, updated_at, updated_by) VALUES ($1, $2, now(), $3)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now(), updated_by = $3`,
    [key, JSON.stringify(value), adminId],
  );
}

export async function deleteSetting(key: string): Promise<void> {
  await db.query('DELETE FROM site_settings WHERE key = $1', [key]);
}
