// ads: SQL queries only.
import { db } from '../config/db';
import type { AdUnit, AdUnitInput, PublicAdUnit } from '../types/ads.types';

const ADMIN_COLUMNS = 'id, name, format, placement, code, width, height, device, enabled, sort, created_at, updated_at';

// The units that are on, for visitors
export async function findEnabled(): Promise<PublicAdUnit[]> {
  const { rows } = await db.query<PublicAdUnit>(
    `SELECT id, format, placement, code, width, height, device
       FROM ad_units
      WHERE enabled
      ORDER BY placement, sort, id`,
  );
  return rows;
}

export async function findAll(): Promise<AdUnit[]> {
  const { rows } = await db.query<AdUnit>(`SELECT ${ADMIN_COLUMNS} FROM ad_units ORDER BY placement, sort, id`);
  return rows;
}

export async function findById(id: number): Promise<AdUnit | null> {
  const { rows } = await db.query<AdUnit>(`SELECT ${ADMIN_COLUMNS} FROM ad_units WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function insert(a: AdUnitInput): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO ad_units (name, format, placement, code, width, height, device, enabled, sort)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [a.name, a.format, a.placement, a.code, a.width, a.height, a.device, a.enabled, a.sort],
  );
  return rows[0].id;
}

// Returns how many rows changed (0 = no such unit)
export async function update(id: number, a: AdUnitInput): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE ad_units
        SET name = $2, format = $3, placement = $4, code = $5, width = $6, height = $7,
            device = $8, enabled = $9, sort = $10
      WHERE id = $1`,
    [id, a.name, a.format, a.placement, a.code, a.width, a.height, a.device, a.enabled, a.sort],
  );
  return rowCount ?? 0;
}

export async function setEnabled(id: number, enabled: boolean): Promise<number> {
  const { rowCount } = await db.query('UPDATE ad_units SET enabled = $2 WHERE id = $1', [id, enabled]);
  return rowCount ?? 0;
}

export async function deleteById(id: number): Promise<number> {
  const { rowCount } = await db.query('DELETE FROM ad_units WHERE id = $1', [id]);
  return rowCount ?? 0;
}
