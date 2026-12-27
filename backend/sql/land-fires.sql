-- Fires on land seen by satellite (NASA FIRMS): every hot spot inside a country the site covers. Shown 24 hours, kept 8 days (to find gas flares).
-- Filled every 30 minutes by src/listeners/landFires.ts (needs FIRMS_MAP_KEY, the same key as the sea fires).
-- Run once, before restarting the backend:  psql ... -f sql/land-fires.sql   (safe to run twice)
-- Needs the country_borders table (npm run import:borders).

CREATE TABLE IF NOT EXISTS land_hotspots (
  id            bigserial        PRIMARY KEY,
  country_code  char(2)          NOT NULL,           -- the country it is in (from country_borders)
  lat           double precision NOT NULL,
  lng           double precision NOT NULL,
  detected_at   timestamptz      NOT NULL,           -- when the satellite saw it
  satellite     varchar(20)      NOT NULL,           -- the FIRMS source, e.g. VIIRS_NOAA20_NRT
  frp           real,                                -- fire power in megawatts
  confidence    char(1)          NOT NULL,           -- 'n' nominal or 'h' high (low ones are not kept)
  -- A ~2 km square (0.02°): places that burn on many days (gas flares, factories) are found by it and not shown
  cell_x        integer          NOT NULL,
  cell_y        integer          NOT NULL,
  created_at    timestamptz      NOT NULL DEFAULT now(),
  CONSTRAINT uq_land_hotspots UNIQUE (satellite, lat, lng, detected_at) -- the same pass read again
);
CREATE INDEX IF NOT EXISTS idx_land_hotspots_time ON land_hotspots (detected_at);
CREATE INDEX IF NOT EXISTS idx_land_hotspots_cell ON land_hotspots (cell_x, cell_y, detected_at);
-- Finding the country of a point is quick with this (it may exist already)
CREATE INDEX IF NOT EXISTS idx_country_borders_geom ON country_borders USING gist (geom);

-- One name for the satellite fires, at sea and on land: "Fire hotspot". Renames the sea fires' event type
-- (shown in the event cards and the admin's Events tab). Fires already on the map keep their old title for their last hours.
UPDATE event_types SET name = 'Fire hotspot (satellite)' WHERE code = 'sea_fire';
