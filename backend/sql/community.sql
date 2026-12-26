-- Community: map makers open an account (confirmed by email), draw their own maps and publish them with a link.
-- Run once, before restarting the backend:  psql ... -f sql/community.sql   (safe to run twice)

-- The map makers. Not the team: they have no access to the admin.
CREATE TABLE IF NOT EXISTS mappers (
  id                serial PRIMARY KEY,
  email             varchar(254) NOT NULL,
  username          varchar(30)  NOT NULL,           -- in the profile link: /u/username
  display_name      varchar(80),
  bio               varchar(500),
  password_hash     varchar(255) NOT NULL,
  email_verified_at timestamptz,                     -- empty = has not clicked the link in the email yet: cannot log in
  disabled          boolean      NOT NULL DEFAULT false, -- switched off by an admin: cannot log in, maps hidden
  token_version     integer      NOT NULL DEFAULT 0,  -- goes up on a new password: older logins stop working
  created_at        timestamptz  NOT NULL DEFAULT now(),
  last_login_at     timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mappers_email ON mappers (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS uq_mappers_username ON mappers (lower(username));

-- One-time links sent by email: confirm the address, or choose a new password. Only a hash is kept.
CREATE TABLE IF NOT EXISTS mapper_tokens (
  token_hash  char(64)    PRIMARY KEY,               -- sha256 of the token in the link
  mapper_id   integer     NOT NULL REFERENCES mappers(id) ON DELETE CASCADE,
  kind        varchar(10) NOT NULL,                  -- 'verify' or 'reset'
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_mapper_tokens_kind CHECK (kind IN ('verify', 'reset'))
);
CREATE INDEX IF NOT EXISTS idx_mapper_tokens_mapper ON mapper_tokens (mapper_id, kind);

-- The maps they draw
CREATE TABLE IF NOT EXISTS community_maps (
  id              serial PRIMARY KEY,
  mapper_id       integer      NOT NULL REFERENCES mappers(id) ON DELETE CASCADE,
  slug            varchar(16)  NOT NULL UNIQUE,      -- the private link: /m/<slug>, random so it can't be guessed
  title           varchar(120) NOT NULL,
  description     text,
  geojson         jsonb        NOT NULL DEFAULT '{"type":"FeatureCollection","features":[]}',
  shape_count     integer      NOT NULL DEFAULT 0,
  center_lng      double precision,                  -- where the map opens
  center_lat      double precision,
  zoom            real,
  basemap         varchar(10)  NOT NULL DEFAULT 'satellite', -- satellite or streets
  -- draft = only its maker; unlisted = anyone with the link; public = also in the Community gallery
  visibility      varchar(10)  NOT NULL DEFAULT 'draft',
  hidden_by_admin boolean      NOT NULL DEFAULT false, -- taken down by an admin (breaks the rules): nobody else sees it
  views           integer      NOT NULL DEFAULT 0,
  published_at    timestamptz,                       -- first time it was shared (unlisted or public)
  created_at      timestamptz  NOT NULL DEFAULT now(),
  updated_at      timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT chk_community_maps_visibility CHECK (visibility IN ('draft', 'unlisted', 'public')),
  CONSTRAINT chk_community_maps_basemap CHECK (basemap IN ('satellite', 'streets'))
);
CREATE INDEX IF NOT EXISTS idx_community_maps_mapper ON community_maps (mapper_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_maps_gallery ON community_maps (published_at DESC) WHERE visibility = 'public' AND NOT hidden_by_admin;
