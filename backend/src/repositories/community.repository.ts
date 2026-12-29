import { db } from '../config/db';
import type { FeatureCollection } from 'geojson';
import type { MapFull, MapInput, MapperAuthRow, MapperMe, MapperPublic, MapSummary, Provider, BasedOn, SiteData } from '../types/community.types';

// ---------- Mappers ----------

const ME = `id, email, username, display_name, bio, socials, password_hash IS NOT NULL AS has_password, created_at,
  COALESCE((SELECT json_agg(json_build_object('provider', i.provider, 'handle', i.handle) ORDER BY i.provider)
              FROM mapper_identities i WHERE i.mapper_id = mappers.id), '[]') AS identities`;

export async function findAuthByLogin(login: string): Promise<MapperAuthRow | null> {
  const { rows } = await db.query<MapperAuthRow>(
    `SELECT id, email, username, password_hash, email_verified_at, disabled, token_version
       FROM mappers WHERE lower(email) = lower($1) OR lower(username) = lower($1) LIMIT 1`,
    [login],
  );
  return rows[0] ?? null;
}

export async function findAuthById(id: number): Promise<MapperAuthRow | null> {
  const { rows } = await db.query<MapperAuthRow>(
    'SELECT id, email, username, password_hash, email_verified_at, disabled, token_version FROM mappers WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}

export async function findByEmail(email: string): Promise<MapperAuthRow | null> {
  const { rows } = await db.query<MapperAuthRow>(
    'SELECT id, email, username, password_hash, email_verified_at, disabled, token_version FROM mappers WHERE lower(email) = lower($1)',
    [email],
  );
  return rows[0] ?? null;
}

export async function usernameTaken(username: string): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM mappers WHERE lower(username) = lower($1)', [username]);
  return rows.length > 0;
}

export async function insertMapper(email: string, username: string, passwordHash: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO mappers (email, username, display_name, password_hash) VALUES ($1, $2, $2, $3) RETURNING id',
    [email, username, passwordHash],
  );
  return rows[0].id;
}

export async function findMe(id: number): Promise<MapperMe | null> {
  const { rows } = await db.query<MapperMe>(`SELECT ${ME} FROM mappers WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function updateProfile(id: number, displayName: string | null, bio: string | null, socials: Record<string, string>): Promise<void> {
  await db.query('UPDATE mappers SET display_name = $1, bio = $2, socials = $3 WHERE id = $4', [displayName, bio, JSON.stringify(socials), id]);
}

export async function setPassword(id: number, hash: string): Promise<void> {
  await db.query('UPDATE mappers SET password_hash = $1, token_version = token_version + 1 WHERE id = $2', [hash, id]);
}

// Removes the password and logs out everywhere
export async function clearPassword(id: number): Promise<void> {
  await db.query('UPDATE mappers SET password_hash = NULL, token_version = token_version + 1 WHERE id = $1', [id]);
}

export async function markVerified(id: number): Promise<void> {
  await db.query('UPDATE mappers SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [id]);
}

export async function touchLogin(id: number): Promise<void> {
  await db.query('UPDATE mappers SET last_login_at = now() WHERE id = $1', [id]);
}

export async function findPublicMapper(username: string): Promise<MapperPublic | null> {
  const { rows } = await db.query<MapperPublic>(
    `SELECT username, display_name, bio, socials, created_at,
            EXISTS (SELECT 1 FROM mapper_identities i WHERE i.mapper_id = mappers.id AND i.provider = 'x'
                       AND lower('https://x.com/' || i.handle) = lower(rtrim(mappers.socials->>'x', '/'))) AS x_verified
       FROM mappers WHERE lower(username) = lower($1) AND NOT disabled AND email_verified_at IS NOT NULL`,
    [username],
  );
  return rows[0] ?? null;
}

// ---------- Google / X accounts ----------

export async function findIdentity(provider: Provider, providerUserId: string): Promise<number | null> {
  const { rows } = await db.query<{ mapper_id: number }>(
    'SELECT mapper_id FROM mapper_identities WHERE provider = $1 AND provider_user_id = $2',
    [provider, providerUserId],
  );
  return rows[0]?.mapper_id ?? null;
}

export async function hasIdentity(mapperId: number, provider: Provider): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM mapper_identities WHERE mapper_id = $1 AND provider = $2', [mapperId, provider]);
  return rows.length > 0;
}

export async function insertIdentity(provider: Provider, providerUserId: string, mapperId: number, handle: string | null): Promise<void> {
  await db.query(
    'INSERT INTO mapper_identities (provider, provider_user_id, mapper_id, handle) VALUES ($1, $2, $3, $4)',
    [provider, providerUserId, mapperId, handle],
  );
}

export async function updateIdentityHandle(provider: Provider, providerUserId: string, handle: string | null): Promise<void> {
  await db.query('UPDATE mapper_identities SET handle = $3 WHERE provider = $1 AND provider_user_id = $2', [provider, providerUserId, handle]);
}

export async function deleteIdentity(mapperId: number, provider: Provider): Promise<boolean> {
  const r = await db.query('DELETE FROM mapper_identities WHERE mapper_id = $1 AND provider = $2', [mapperId, provider]);
  return (r.rowCount ?? 0) > 0;
}

export async function countIdentities(mapperId: number): Promise<number> {
  const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM mapper_identities WHERE mapper_id = $1', [mapperId]);
  return rows[0].n;
}

// A new account made with Google / X: no password, already confirmed
export async function insertSocialMapper(email: string | null, username: string, displayName: string | null, socials: Record<string, string>): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO mappers (email, username, display_name, password_hash, email_verified_at, socials)
     VALUES ($1, $2, $3, NULL, now(), $4) RETURNING id`,
    [email, username, displayName || username, JSON.stringify(socials)],
  );
  return rows[0].id;
}

// After linking X: show it on the profile, unless they already put another X link there
export async function setSocialIfEmpty(mapperId: number, site: string, url: string): Promise<void> {
  await db.query(
    `UPDATE mappers SET socials = socials || jsonb_build_object($2::text, $3::text) WHERE id = $1 AND NOT socials ? $2`,
    [mapperId, site, url],
  );
}

// ---------- One-time email links ----------

export async function insertToken(hash: string, mapperId: number, kind: 'verify' | 'reset', hours: number): Promise<void> {
  // A new link replaces the older unused ones of the same kind
  await db.query('DELETE FROM mapper_tokens WHERE mapper_id = $1 AND kind = $2', [mapperId, kind]);
  await db.query(`INSERT INTO mapper_tokens (token_hash, mapper_id, kind, expires_at) VALUES ($1, $2, $3, now() + $4 * interval '1 hour')`, [
    hash,
    mapperId,
    kind,
    hours,
  ]);
}

// Uses the link once: returns its mapper, or null if it is unknown, used or too old
export async function useToken(hash: string, kind: 'verify' | 'reset'): Promise<number | null> {
  const { rows } = await db.query<{ mapper_id: number }>(
    `UPDATE mapper_tokens SET used_at = now()
      WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now()
      RETURNING mapper_id`,
    [hash, kind],
  );
  return rows[0]?.mapper_id ?? null;
}

// When the last link of this kind was sent (to not send one every second)
export async function lastTokenAt(mapperId: number, kind: 'verify' | 'reset'): Promise<Date | null> {
  const { rows } = await db.query<{ created_at: Date }>(
    'SELECT created_at FROM mapper_tokens WHERE mapper_id = $1 AND kind = $2 ORDER BY created_at DESC LIMIT 1',
    [mapperId, kind],
  );
  return rows[0]?.created_at ?? null;
}

// ---------- Maps ----------

// The first 300 shapes, for the little drawing on a card (the whole map can be thousands)
const PREVIEW = `jsonb_build_object('type', 'FeatureCollection', 'features',
                   COALESCE((SELECT jsonb_agg(f) FROM (SELECT f FROM jsonb_array_elements(m.geojson->'features') f LIMIT 300) s), '[]'::jsonb)) AS preview`;
const SUMMARY = `m.id, m.slug, m.title, m.description, m.shape_count, m.visibility, m.hidden_by_admin, m.views,
                 m.published_at, m.updated_at, u.username, u.display_name`;
const FULL = `${SUMMARY}, m.geojson, m.center_lng, m.center_lat, m.zoom, m.basemap, m.allow_copy, m.based_on, m.site_data,
              (SELECT count(*)::int FROM community_maps c WHERE c.copied_from = m.id) AS copies`;

// The live map's data added to a map: the countries and layers so far, plus the new ones, and when
const SITE_DATA = (param: string) => `CASE WHEN ${param}::jsonb IS NULL THEN m.site_data ELSE jsonb_build_object(
    'countries', (SELECT jsonb_agg(DISTINCT v) FROM jsonb_array_elements_text(COALESCE(m.site_data->'countries', '[]') || (${param}::jsonb->'countries')) v),
    'layers', (SELECT jsonb_agg(DISTINCT v) FROM jsonb_array_elements_text(COALESCE(m.site_data->'layers', '[]') || (${param}::jsonb->'layers')) v),
    'at', now()) END`;

// Shown to people other than the maker: shared, not taken down, maker not switched off
const VISIBLE = `m.visibility <> 'draft' AND NOT m.hidden_by_admin AND NOT u.disabled`;

export async function findMyMaps(mapperId: number): Promise<MapSummary[]> {
  const { rows } = await db.query<MapSummary>(
    `SELECT ${SUMMARY}, ${PREVIEW} FROM community_maps m JOIN mappers u ON u.id = m.mapper_id
      WHERE m.mapper_id = $1 ORDER BY m.updated_at DESC`,
    [mapperId],
  );
  return rows;
}

export async function findMyMap(mapperId: number, id: number): Promise<MapFull | null> {
  const { rows } = await db.query<MapFull>(
    `SELECT ${FULL} FROM community_maps m JOIN mappers u ON u.id = m.mapper_id WHERE m.id = $1 AND m.mapper_id = $2`,
    [id, mapperId],
  );
  return rows[0] ?? null;
}

export async function countMyMaps(mapperId: number): Promise<number> {
  const { rows } = await db.query<{ n: string }>('SELECT count(*) AS n FROM community_maps WHERE mapper_id = $1', [mapperId]);
  return Number(rows[0].n);
}

export async function insertMap(
  mapperId: number,
  slug: string,
  input: MapInput,
  geojson: FeatureCollection,
  copy: { from: number; basedOn: BasedOn; siteData: SiteData | null } | null = null,
): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO community_maps (mapper_id, slug, title, description, geojson, shape_count, center_lng, center_lat, zoom, basemap, visibility, published_at,
                                 allow_copy, copied_from, based_on, site_data)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::varchar, CASE WHEN $11::varchar <> 'draft' THEN now() END,
            $12, $13, $14::jsonb, CASE WHEN $15::jsonb IS NOT NULL THEN $15::jsonb ELSE ${SITE_DATA('$16').replace(/m\.site_data/g, 'NULL::jsonb')} END
     RETURNING id`,
    [
      mapperId, slug, input.title, input.description, JSON.stringify(geojson), geojson.features.length, input.centerLng, input.centerLat, input.zoom, input.basemap, input.visibility,
      input.allowCopy, copy?.from ?? null, copy ? JSON.stringify(copy.basedOn) : null, copy?.siteData ? JSON.stringify(copy.siteData) : null,
      input.siteData ? JSON.stringify(input.siteData) : null,
    ],
  );
  return rows[0].id;
}

export async function updateMap(mapperId: number, id: number, input: MapInput, geojson: FeatureCollection): Promise<boolean> {
  const result = await db.query(
    `UPDATE community_maps m
        SET title = $1, description = $2, geojson = $3, shape_count = $4, center_lng = $5, center_lat = $6, zoom = $7,
            basemap = $8, visibility = $9::varchar, updated_at = now(),
            published_at = COALESCE(published_at, CASE WHEN $9::varchar <> 'draft' THEN now() END),
            allow_copy = $12, site_data = ${SITE_DATA('$13')}
      WHERE id = $10 AND mapper_id = $11`,
    [
      input.title, input.description, JSON.stringify(geojson), geojson.features.length, input.centerLng, input.centerLat, input.zoom, input.basemap, input.visibility, id, mapperId,
      input.allowCopy, input.siteData ? JSON.stringify(input.siteData) : null,
    ],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function deleteMap(mapperId: number, id: number): Promise<boolean> {
  const result = await db.query('DELETE FROM community_maps WHERE id = $1 AND mapper_id = $2', [id, mapperId]);
  return (result.rowCount ?? 0) > 0;
}

// The gallery: public maps, newest first (or most viewed), with an optional search
export async function findGallery(opts: { q: string | null; sort: 'new' | 'popular'; limit: number; offset: number }): Promise<MapSummary[]> {
  const { rows } = await db.query<MapSummary>(
    `SELECT ${SUMMARY}, ${PREVIEW} FROM community_maps m JOIN mappers u ON u.id = m.mapper_id
      WHERE m.visibility = 'public' AND NOT m.hidden_by_admin AND NOT u.disabled
        AND ($1::text IS NULL OR m.title ILIKE '%' || $1 || '%' OR m.description ILIKE '%' || $1 || '%' OR u.username ILIKE '%' || $1 || '%')
      ORDER BY ${opts.sort === 'popular' ? 'm.views DESC, m.published_at DESC' : 'm.published_at DESC'}
      LIMIT $2 OFFSET $3`,
    [opts.q, opts.limit, opts.offset],
  );
  return rows;
}

export async function findPublicMapsOf(username: string): Promise<MapSummary[]> {
  const { rows } = await db.query<MapSummary>(
    `SELECT ${SUMMARY}, ${PREVIEW} FROM community_maps m JOIN mappers u ON u.id = m.mapper_id
      WHERE lower(u.username) = lower($1) AND m.visibility = 'public' AND NOT m.hidden_by_admin AND NOT u.disabled
      ORDER BY m.published_at DESC LIMIT 200`,
    [username],
  );
  return rows;
}

// A shared map by its link. Counts one view.
export async function findBySlug(slug: string): Promise<MapFull | null> {
  const { rows } = await db.query<MapFull>(
    `UPDATE community_maps m SET views = m.views + 1 FROM mappers u
      WHERE u.id = m.mapper_id AND m.slug = $1 AND ${VISIBLE}
      RETURNING ${FULL}`,
    [slug],
  );
  return rows[0] ?? null;
}

// A map to copy: shared and visible to others, or the maker's own (any). Does not count a view.
export async function findForCopy(slug: string, mapperId: number): Promise<(MapFull & { mapper_id: number }) | null> {
  const { rows } = await db.query<MapFull & { mapper_id: number }>(
    `SELECT ${FULL}, m.mapper_id FROM community_maps m JOIN mappers u ON u.id = m.mapper_id
      WHERE m.slug = $1 AND (m.mapper_id = $2 OR (${VISIBLE}))`,
    [slug, mapperId],
  );
  return rows[0] ?? null;
}

// For the share page and its picture: the map, without counting a view
export interface ShareInfo {
  slug: string;
  title: string;
  description: string | null;
  username: string;
  display_name: string | null;
  geojson: FeatureCollection;
  updated_at: string;
}
export async function findShareInfo(slug: string): Promise<ShareInfo | null> {
  const { rows } = await db.query<ShareInfo>(
    `SELECT m.slug, m.title, m.description, u.username, u.display_name, m.geojson, m.updated_at
       FROM community_maps m JOIN mappers u ON u.id = m.mapper_id WHERE m.slug = $1 AND ${VISIBLE}`,
    [slug],
  );
  return rows[0] ?? null;
}

// ---------- Admin ----------

export async function findAllMapsForAdmin(q: string | null): Promise<MapSummary[]> {
  const { rows } = await db.query<MapSummary>(
    `SELECT ${SUMMARY}, NULL::jsonb AS preview FROM community_maps m JOIN mappers u ON u.id = m.mapper_id
      WHERE m.visibility <> 'draft'
        AND ($1::text IS NULL OR m.title ILIKE '%' || $1 || '%' OR u.username ILIKE '%' || $1 || '%')
      ORDER BY m.published_at DESC NULLS LAST LIMIT 500`,
    [q],
  );
  return rows;
}

export async function setMapHidden(id: number, hidden: boolean): Promise<boolean> {
  const result = await db.query('UPDATE community_maps SET hidden_by_admin = $1 WHERE id = $2', [hidden, id]);
  return (result.rowCount ?? 0) > 0;
}

export interface MapperAdminRow {
  id: number;
  username: string;
  email: string;
  display_name: string | null;
  email_verified_at: string | null;
  disabled: boolean;
  created_at: string;
  last_login_at: string | null;
  maps: number;
}

export async function findMappersForAdmin(q: string | null): Promise<MapperAdminRow[]> {
  const { rows } = await db.query<MapperAdminRow>(
    `SELECT u.id, u.username, u.email, u.display_name, u.email_verified_at, u.disabled, u.created_at, u.last_login_at,
            (SELECT count(*)::int FROM community_maps m WHERE m.mapper_id = u.id) AS maps
       FROM mappers u
      WHERE $1::text IS NULL OR u.username ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%'
      ORDER BY u.created_at DESC LIMIT 500`,
    [q],
  );
  return rows;
}

// Switching a mapper off also logs them out (token_version + 1)
export async function setMapperDisabled(id: number, disabled: boolean): Promise<boolean> {
  const result = await db.query(
    'UPDATE mappers SET disabled = $1, token_version = token_version + CASE WHEN $1 THEN 1 ELSE 0 END WHERE id = $2',
    [disabled, id],
  );
  return (result.rowCount ?? 0) > 0;
}
