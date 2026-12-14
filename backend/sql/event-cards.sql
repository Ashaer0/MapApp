-- Event cards: a photo, a source and "checked by a person" on any event.
-- Run once, before restarting the backend:  psql ... -f sql/event-cards.sql

ALTER TABLE events
  -- The photo on the event's card (the site's pictures table, like articles and history)
  ADD COLUMN IF NOT EXISTS image_id integer,
  -- Where the photo / the facts come from: a link or a name, e.g. "US Navy"
  ADD COLUMN IF NOT EXISTS source text,
  -- The admin who checked the event and wrote its card. Not empty = checked:
  -- a checked fire at sea is not deleted after 24 hours like the other satellite fires.
  ADD COLUMN IF NOT EXISTS checked_by integer;

-- DROP … IF EXISTS first, so running the file a second time does no harm
ALTER TABLE events
  DROP CONSTRAINT IF EXISTS fk_events_image,
  DROP CONSTRAINT IF EXISTS fk_events_checked_by,
  DROP CONSTRAINT IF EXISTS chk_events_source,
  ADD CONSTRAINT fk_events_image FOREIGN KEY (image_id) REFERENCES images(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_events_checked_by FOREIGN KEY (checked_by) REFERENCES admins(id) ON DELETE SET NULL,
  ADD CONSTRAINT chk_events_source CHECK (char_length(source) <= 500);
