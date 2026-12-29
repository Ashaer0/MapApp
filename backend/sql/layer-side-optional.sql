-- A frontline layer's side is optional: a layer can belong to a country only (e.g. "Ceasefire line",
-- "Disputed area"). Such a layer has no side, so it keeps its own country, and shows in grey on the map
-- unless its shapes have their own colours.
-- Run once, BEFORE restarting the backend:  psql ... -f sql/layer-side-optional.sql   (safe to run twice)

ALTER TABLE map_layers ALTER COLUMN side_id DROP NOT NULL;

-- The country of a layer without a side (a layer with a side takes its side's country)
ALTER TABLE map_layers ADD COLUMN IF NOT EXISTS country_code char(2);

-- Every layer needs a side or a country, or it would belong nowhere
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'map_layers_side_or_country') THEN
    ALTER TABLE map_layers ADD CONSTRAINT map_layers_side_or_country CHECK (side_id IS NOT NULL OR country_code IS NOT NULL);
  END IF;
END $$;
