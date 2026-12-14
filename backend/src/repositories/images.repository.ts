import { db } from '../config/db';

// The site's pictures (the "images" table): article covers and pictures in their text,
// history covers, step pictures and pictures in "Why", and the photos on event cards.

export async function insertImage(contentType: string, data: Buffer): Promise<number> {
  const { rows } = await db.query<{ id: number }>('INSERT INTO images (content_type, data) VALUES ($1, $2) RETURNING id', [
    contentType,
    data,
  ]);
  return rows[0].id;
}

export async function findImage(id: number): Promise<{ content_type: string; data: Buffer } | null> {
  const { rows } = await db.query<{ content_type: string; data: Buffer }>('SELECT content_type, data FROM images WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function imageExists(id: number): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM images WHERE id = $1', [id]);
  return rows.length > 0;
}

// Removes pictures nothing uses anymore, uploaded more than a day ago.
// They come from deleted articles / stories, pictures removed from a text, or uploads never saved.
// A day of margin: an admin may be writing something with new pictures right now.
// Inside a text a picture is src="/api/images/12" (or the old address src="/api/articles/images/12"):
// '%/images/12"%' finds both, and not 112 or 120.
export async function deleteUnusedImages(): Promise<number> {
  const result = await db.query(
    `DELETE FROM images i
      WHERE i.created_at < now() - interval '1 day'
        -- Articles: the cover and pictures inside the text
        AND NOT EXISTS (
          SELECT 1 FROM articles a
           WHERE a.cover_image_id = i.id
              OR a.body LIKE '%/images/' || i.id || '"%'
        )
        -- History stories: the cover, pictures in "Why" and the step pictures
        AND NOT EXISTS (
          SELECT 1 FROM history_events h
           WHERE h.cover_image_id = i.id
              OR h.why LIKE '%/images/' || i.id || '"%'
        )
        AND NOT EXISTS (SELECT 1 FROM history_steps s WHERE s.image_id = i.id)
        -- The photos on event cards
        AND NOT EXISTS (SELECT 1 FROM events e WHERE e.image_id = i.id)`,
  );
  return result.rowCount ?? 0;
}