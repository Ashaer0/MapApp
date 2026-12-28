import { db } from '../config/db';
import type { OrbatUnit, OrbatUnitInput } from '../types/orbat.types';

const COLUMNS = `u.id, u.side_id, s.name AS side_name, s.color AS side_color, s.country_code, u.parent_id, u.name, u.short_name,
       u.unit_type, u.echelon, u.affiliation, u.headquarters, u.lng, u.lat, u.commander, u.strength, u.equipment,
       u.description, u.source, u.sort_order, u.updated_at`;

// Every unit (or one country's), grouped by side, then in the admin's order
export async function findAll(country?: string): Promise<OrbatUnit[]> {
  const { rows } = await db.query<OrbatUnit>(
    `SELECT ${COLUMNS}
       FROM orbat_units u
       JOIN sides s ON s.id = u.side_id
      WHERE ($1::text IS NULL OR s.country_code = $1)
      ORDER BY s.country_code, s.name, u.sort_order, u.id`,
    [country ?? null],
  );
  return rows;
}

export async function findById(id: number): Promise<OrbatUnit | null> {
  const { rows } = await db.query<OrbatUnit>(`SELECT ${COLUMNS} FROM orbat_units u JOIN sides s ON s.id = u.side_id WHERE u.id = $1`, [id]);
  return rows[0] ?? null;
}

// The chain above a unit: its parent, the parent's parent… (to refuse a loop: a unit under its own sub-unit)
export async function ancestorIds(id: number): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE up AS (
       SELECT parent_id AS id, 1 AS depth FROM orbat_units WHERE id = $1
       UNION ALL
       SELECT u.parent_id, up.depth + 1 FROM orbat_units u JOIN up ON u.id = up.id WHERE up.depth < 50
     )
     SELECT id FROM up WHERE id IS NOT NULL`,
    [id],
  );
  return rows.map((r) => r.id);
}

export async function insert(input: OrbatUnitInput, adminId: number): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO orbat_units (side_id, parent_id, name, short_name, unit_type, echelon, affiliation, headquarters, lng, lat,
                              commander, strength, equipment, description, source, sort_order, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     RETURNING id`,
    [...values(input), adminId],
  );
  return rows[0].id;
}

export async function update(id: number, input: OrbatUnitInput): Promise<boolean> {
  const result = await db.query(
    `UPDATE orbat_units
        SET side_id = $1, parent_id = $2, name = $3, short_name = $4, unit_type = $5, echelon = $6, affiliation = $7,
            headquarters = $8, lng = $9, lat = $10, commander = $11, strength = $12, equipment = $13, description = $14,
            source = $15, sort_order = $16, updated_at = now()
      WHERE id = $17`,
    [...values(input), id],
  );
  return (result.rowCount ?? 0) > 0;
}

// Only the place on the map (dragging a unit in the map editor); null = take it off the map
export async function setPosition(id: number, lng: number | null, lat: number | null): Promise<boolean> {
  const result = await db.query('UPDATE orbat_units SET lng = $1, lat = $2, updated_at = now() WHERE id = $3', [lng, lat, id]);
  return (result.rowCount ?? 0) > 0;
}

export async function deleteById(id: number): Promise<number> {
  const result = await db.query('DELETE FROM orbat_units WHERE id = $1', [id]);
  return result.rowCount ?? 0;
}

// Moving a unit to another side: its sub-units go with it, so the tree stays on one side
export async function moveSubtreeToSide(id: number, sideId: number): Promise<void> {
  await db.query(
    `WITH RECURSIVE down AS (
       SELECT id FROM orbat_units WHERE parent_id = $1
       UNION ALL
       SELECT u.id FROM orbat_units u JOIN down ON u.parent_id = down.id
     )
     UPDATE orbat_units SET side_id = $2, updated_at = now() WHERE id IN (SELECT id FROM down)`,
    [id, sideId],
  );
}

function values(i: OrbatUnitInput) {
  return [
    i.sideId, i.parentId, i.name, i.shortName, i.unitType, i.echelon, i.affiliation, i.headquarters, i.lng, i.lat,
    i.commander, i.strength, i.equipment, i.description, i.source, i.sortOrder,
  ];
}
