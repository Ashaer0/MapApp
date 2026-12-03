// articles: SQL queries only.
import { db } from '../config/db';
import type { AdminArticle, Article, ArticleInput, ArticleSummary } from '../types/articles.types';

const SUMMARY_COLUMNS = 'id, title, summary, lang, cover_image_id, published_at';
const ADMIN_COLUMNS = `${SUMMARY_COLUMNS}, body, status, created_at, updated_at`;

// The site's list: published articles, newest first. lang = null → both languages.
export async function findPublished(lang: 'en' | 'ar' | null): Promise<ArticleSummary[]> {
  const { rows } = await db.query<ArticleSummary>(
    `SELECT ${SUMMARY_COLUMNS}
       FROM articles
      WHERE status = 'published'
        AND ($1::text IS NULL OR lang = $1::text)
      ORDER BY published_at DESC
      LIMIT 100`,
    [lang],
  );
  return rows;
}

// One published article, or null (a draft is not found for visitors)
export async function findPublishedById(id: number): Promise<Article | null> {
  const { rows } = await db.query<Article>(
    `SELECT ${SUMMARY_COLUMNS}, body, updated_at FROM articles WHERE id = $1 AND status = 'published'`,
    [id],
  );
  return rows[0] ?? null;
}

// For the admin: every article, drafts too, newest first
export async function findAll(): Promise<AdminArticle[]> {
  const { rows } = await db.query<AdminArticle>(
    `SELECT ${ADMIN_COLUMNS} FROM articles ORDER BY COALESCE(published_at, created_at) DESC`,
  );
  return rows;
}

export async function findById(id: number): Promise<AdminArticle | null> {
  const { rows } = await db.query<AdminArticle>(`SELECT ${ADMIN_COLUMNS} FROM articles WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

// $6::text / $7::text: the status is used twice, Postgres must know it's the same type both times.
// published_at is set the first time the article is published, and kept after that
// (hiding and showing it again does not move it to the top of the list).
export async function insert(a: ArticleInput, adminId: number | null): Promise<AdminArticle> {
  const { rows } = await db.query<AdminArticle>(
    `INSERT INTO articles (title, summary, body, lang, cover_image_id, status, published_at, created_by)
     VALUES ($1, $2, $3, $4, $5, $6::text, CASE WHEN $6::text = 'published' THEN now() END, $7)
     RETURNING ${ADMIN_COLUMNS}`,
    [a.title, a.summary, a.body, a.lang, a.coverImageId, a.status, adminId],
  );
  return rows[0];
}

// Returns the saved article, or null if there's no article with that id
export async function update(id: number, a: ArticleInput): Promise<AdminArticle | null> {
  const { rows } = await db.query<AdminArticle>(
    `UPDATE articles
        SET title = $2, summary = $3, body = $4, lang = $5, cover_image_id = $6, status = $7::text,
            published_at = CASE WHEN $7::text = 'published' THEN COALESCE(published_at, now()) ELSE published_at END,
            updated_at = now()
      WHERE id = $1
      RETURNING ${ADMIN_COLUMNS}`,
    [id, a.title, a.summary, a.body, a.lang, a.coverImageId, a.status],
  );
  return rows[0] ?? null;
}

// Returns how many rows were deleted (0 = no article with that id)
export async function deleteById(id: number): Promise<number> {
  const result = await db.query('DELETE FROM articles WHERE id = $1', [id]);
  return result.rowCount ?? 0;
}

// ---------- Pictures ----------

export async function insertImage(contentType: string, data: Buffer): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO article_images (content_type, data) VALUES ($1, $2) RETURNING id',
    [contentType, data],
  );
  return rows[0].id;
}

export async function findImage(id: number): Promise<{ content_type: string; data: Buffer } | null> {
  const { rows } = await db.query<{ content_type: string; data: Buffer }>(
    'SELECT content_type, data FROM article_images WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}
