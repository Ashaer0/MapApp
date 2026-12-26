-- ORBAT (order of battle): the military units of each side, their chain of command and where they are.
-- Run once, before restarting the backend:  psql ... -f sql/orbat.sql   (safe to run twice: IF NOT EXISTS)

CREATE TABLE IF NOT EXISTS orbat_units (
  id           serial PRIMARY KEY,
  side_id      integer      NOT NULL REFERENCES sides(id) ON DELETE CASCADE,
  -- The unit it belongs to (a brigade's division…). Deleting a unit moves its units up to the top.
  parent_id    integer      REFERENCES orbat_units(id) ON DELETE SET NULL,
  name         varchar(150) NOT NULL,             -- "3rd Mechanized Brigade"
  short_name   varchar(40),                       -- written next to the symbol on the map: "3 Mech Bde"
  unit_type    varchar(30)  NOT NULL,             -- infantry, armor, artillery… (the symbol's icon)
  echelon      varchar(20)  NOT NULL DEFAULT 'none', -- team … army_group (the marks above the symbol)
  affiliation  varchar(10)  NOT NULL DEFAULT 'hostile', -- the frame: friend, hostile, neutral, unknown
  headquarters boolean      NOT NULL DEFAULT false, -- a headquarters (the staff under the symbol)
  lng          double precision,                  -- empty = in the ORBAT tree only, not on the map
  lat          double precision,
  commander    varchar(150),
  strength     varchar(100),                      -- free text: "~3,000", "4 battalions"
  equipment    varchar(500),
  description  text,
  source       varchar(500),
  sort_order   integer      NOT NULL DEFAULT 0,
  created_by   integer REFERENCES admins(id) ON DELETE SET NULL,
  created_at   timestamptz  NOT NULL DEFAULT now(),
  updated_at   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT chk_orbat_affiliation CHECK (affiliation IN ('friend', 'hostile', 'neutral', 'unknown')),
  CONSTRAINT chk_orbat_position CHECK ((lng IS NULL) = (lat IS NULL) AND (lng IS NULL OR (lng BETWEEN -180 AND 180 AND lat BETWEEN -90 AND 90))),
  CONSTRAINT chk_orbat_not_own_parent CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_orbat_units_side ON orbat_units (side_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_orbat_units_parent ON orbat_units (parent_id);
