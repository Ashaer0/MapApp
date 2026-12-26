-- Users of the admin (the team): each one gets a role, can be switched off, and can have their sessions ended.
--   admin  — everything, including the Users and Ads tabs
--   editor — the map (events, bases, frontlines, forces, weapons, imports, history), articles and news
--   writer — articles and news only
-- Run once, BEFORE restarting the backend with this version (logging in needs these columns):
--   psql ... -f sql/users.sql   (safe to run twice)
-- Everyone who is already an admin stays an admin.

ALTER TABLE admins ADD COLUMN IF NOT EXISTS role          varchar(10)  NOT NULL DEFAULT 'admin';
ALTER TABLE admins ADD COLUMN IF NOT EXISTS display_name  varchar(100);
ALTER TABLE admins ADD COLUMN IF NOT EXISTS disabled      boolean      NOT NULL DEFAULT false;
-- Goes up when the password changes or the user is switched off: every token made before stops working
ALTER TABLE admins ADD COLUMN IF NOT EXISTS token_version integer      NOT NULL DEFAULT 0;
ALTER TABLE admins ADD COLUMN IF NOT EXISTS created_at    timestamptz  NOT NULL DEFAULT now();
ALTER TABLE admins ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_admins_role') THEN
    ALTER TABLE admins ADD CONSTRAINT chk_admins_role CHECK (role IN ('admin', 'editor', 'writer'));
  END IF;
END $$;
