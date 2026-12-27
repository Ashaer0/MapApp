-- Fire hotspots on land seen by satellite (NASA FIRMS), the whole world.
-- Filled every hour by src/listeners/landFires.ts (needs FIRMS_MAP_KEY, the same key as the sea fires).
-- Run once, before restarting the backend:  psql ... -f sql/land-fires.sql   (safe to run twice)
-- Then once:  npm run import:fire-borders   (the world's countries, to know where each hotspot is)

-- Every country of the world, cut into small pieces so finding the country of a point is quick.
-- A hotspot in none of them is at sea: the sea fire check (config/seaFires.ts) handles those.
CREATE TABLE IF NOT EXISTS fire_borders (
  id    serial   PRIMARY KEY,
  code  char(2)  NOT NULL,
  geom  geometry(Polygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fire_borders_geom ON fire_borders USING gist (geom);

-- The hotspots themselves: only the last ~26 hours are kept (they are shown 24 hours)
CREATE TABLE IF NOT EXISTS land_hotspots (
  id            bigserial        PRIMARY KEY,
  country_code  char(2)          NOT NULL,
  lat           double precision NOT NULL,
  lng           double precision NOT NULL,
  detected_at   timestamptz      NOT NULL,           -- when the satellite saw it
  satellite     varchar(20)      NOT NULL,           -- the FIRMS source, e.g. VIIRS_NOAA20_NRT
  frp           real,                                -- fire power in megawatts
  confidence    char(1)          NOT NULL,           -- 'n' nominal or 'h' high (low ones are not kept)
  cell_x        integer          NOT NULL,           -- the ~2 km square it is in (0.02°), for the gas flare check
  cell_y        integer          NOT NULL,
  CONSTRAINT uq_land_hotspots UNIQUE (satellite, lat, lng, detected_at)
);
CREATE INDEX IF NOT EXISTS idx_land_hotspots_time ON land_hotspots (detected_at);
CREATE INDEX IF NOT EXISTS idx_land_hotspots_place ON land_hotspots (lng, lat);

-- Which ~2 km squares had heat on which day, for the last 8 days (small: one row per square and day)
CREATE TABLE IF NOT EXISTS land_fire_days (
  cell_x  integer NOT NULL,
  cell_y  integer NOT NULL,
  day     date    NOT NULL,
  PRIMARY KEY (cell_x, cell_y, day)
);

-- Squares that burn all the time (gas flares, refineries, factories): heat on 3+ days of the last week,
-- counting the 8 squares around. Worked out again after each check. Their hotspots are not shown.
CREATE TABLE IF NOT EXISTS land_steady_cells (
  cell_x  integer NOT NULL,
  cell_y  integer NOT NULL,
  PRIMARY KEY (cell_x, cell_y)
);

-- One name for the satellite fires, at sea and on land: "Fire hotspot". Renames the sea fires' event type
-- (shown in the event cards and the admin's Events tab). Fires already on the map keep their old title for their last hours.
UPDATE event_types SET name = 'Fire hotspot (satellite)' WHERE code = 'sea_fire';
