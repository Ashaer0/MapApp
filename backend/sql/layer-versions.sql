-- Frontline versions in the new admin (Frontlines screen and layer editor):
--   * a note on each version ("what changed"), and how it was made (drawn, upload, restore)
--   * when someone last confirmed that a layer that has not changed is still right
-- Run once, BEFORE restarting the backend:  psql ... -f sql/layer-versions.sql   (safe to run twice)

-- Optional note written when saving: "Advance west of Myrnohrad after the 25 Dec reports."
ALTER TABLE map_layers ADD COLUMN IF NOT EXISTS note varchar(500);

-- How the version was made: 'drawn' (map editor), 'upload' (KML / KMZ), 'restore' (an old version put back).
-- NULL = saved before this file, or by the Import map tab.
ALTER TABLE map_layers ADD COLUMN IF NOT EXISTS source varchar(10);

-- "Still right": the Frontlines screen warns about a layer that has not changed for a week,
-- unless someone checked it after its last version. One row per layer name.
CREATE TABLE IF NOT EXISTS layer_checks (
  name       text PRIMARY KEY,
  checked_at timestamptz NOT NULL DEFAULT now(),
  checked_by integer REFERENCES admins (id) ON DELETE SET NULL
);
