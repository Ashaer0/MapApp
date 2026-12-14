-- Pictures get their own name: the table "article_images" becomes "images".
-- It is the SAME table: the same pictures with the same ids; nothing is copied.
-- The links to it (article covers, history covers and steps, event cards) point to the table itself,
-- not to its name, so they keep working.
-- Run once on each database (local and RDS), BEFORE history.sql (if not run yet), event-cards.sql and restarting the backend:
--   psql ... -d conflict_map -f images.sql
-- Safe to run twice: the second time it finds nothing to do.

BEGIN;

ALTER TABLE IF EXISTS article_images RENAME TO images;
-- Its id counter and its key get the new name too (only names: they work the same)
ALTER SEQUENCE IF EXISTS article_images_id_seq RENAME TO images_id_seq;
ALTER INDEX IF EXISTS article_images_pkey RENAME TO images_pkey;

-- The pictures inside texts have their address written in the text: change it to the new one.
-- The old address keeps working too (/api/articles/images/12), this only tidies the texts.
-- The "updated_at" triggers are paused, so the articles don't all look "updated today".
ALTER TABLE articles DISABLE TRIGGER trg_articles_updated_at;
UPDATE articles
   SET body = replace(body, 'src="/api/articles/images/', 'src="/api/images/')
 WHERE body LIKE '%src="/api/articles/images/%';
ALTER TABLE articles ENABLE TRIGGER trg_articles_updated_at;

-- History stories: only if their table exists (a database where history.sql wasn't run yet has none)
DO $$
BEGIN
  IF to_regclass('history_events') IS NOT NULL THEN
    ALTER TABLE history_events DISABLE TRIGGER trg_history_updated_at;
    UPDATE history_events
       SET why = replace(why, 'src="/api/articles/images/', 'src="/api/images/')
     WHERE why LIKE '%src="/api/articles/images/%';
    ALTER TABLE history_events ENABLE TRIGGER trg_history_updated_at;
  END IF;
END $$;

COMMIT;
