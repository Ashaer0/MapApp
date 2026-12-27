-- Community: map makers open an account (confirmed by email, or with Google / X), draw their own maps and publish them with a link.
-- Run once, before restarting the backend:  psql ... -f sql/community.sql   (safe to run twice)

-- The map makers. Not the team: they have no access to the admin.
CREATE TABLE IF NOT EXISTS mappers (
  id                serial PRIMARY KEY,
  email             varchar(254),                    -- empty for an account made with X (X gives no email)
  username          varchar(30)  NOT NULL,           -- in the profile link: /u/username
  display_name      varchar(80),
  bio               varchar(500),
  password_hash     varchar(255),                    -- empty for an account made with Google / X until they choose a password
  email_verified_at timestamptz,                     -- empty = has not clicked the link in the email yet: cannot log in
                                                     -- (accounts made with Google / X are confirmed when they are made)
  disabled          boolean      NOT NULL DEFAULT false, -- switched off by an admin: cannot log in, maps hidden
  token_version     integer      NOT NULL DEFAULT 0,  -- goes up on a new password: older logins stop working
  created_at        timestamptz  NOT NULL DEFAULT now(),
  last_login_at     timestamptz,
  socials           jsonb        NOT NULL DEFAULT '{}' -- links shown on the profile: {"x": "https://x.com/…", "telegram": …}
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mappers_email ON mappers (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS uq_mappers_username ON mappers (lower(username));
-- For a database that ran an older copy of this file
ALTER TABLE mappers ALTER COLUMN email DROP NOT NULL;
ALTER TABLE mappers ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE mappers ADD COLUMN IF NOT EXISTS socials jsonb NOT NULL DEFAULT '{}';

-- Google / X accounts linked to a map maker: they log in with them (one of each per map maker)
CREATE TABLE IF NOT EXISTS mapper_identities (
  provider          varchar(10)  NOT NULL,           -- 'google' or 'x'
  provider_user_id  varchar(100) NOT NULL,           -- the account's id at Google / X (never changes)
  mapper_id         integer      NOT NULL REFERENCES mappers(id) ON DELETE CASCADE,
  handle            varchar(254),                    -- shown on the account page: the Google email, or the X @username
  created_at        timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_user_id),
  CONSTRAINT uq_mapper_identities_one_each UNIQUE (mapper_id, provider),
  CONSTRAINT chk_mapper_identities_provider CHECK (provider IN ('google', 'x'))
);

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

-- Copying maps (اقتباس): a map maker can copy a shared map, or data from the live map, and change it freely.
-- The source is always credited on the copy, and kept even if the original is changed or deleted.
ALTER TABLE community_maps ADD COLUMN IF NOT EXISTS allow_copy  boolean NOT NULL DEFAULT true; -- the maker lets others copy it
ALTER TABLE community_maps ADD COLUMN IF NOT EXISTS copied_from integer REFERENCES community_maps(id) ON DELETE SET NULL; -- for "copied N times"
ALTER TABLE community_maps ADD COLUMN IF NOT EXISTS based_on    jsonb;   -- the community map it was copied from: {slug, title, username, display_name, at}
ALTER TABLE community_maps ADD COLUMN IF NOT EXISTS site_data   jsonb;   -- data copied from the live map: {countries: [...], layers: [...], at}
CREATE INDEX IF NOT EXISTS idx_community_maps_copied_from ON community_maps (copied_from) WHERE copied_from IS NOT NULL;
