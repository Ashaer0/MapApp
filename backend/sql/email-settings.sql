-- The site's email settings (SMTP), set by an admin in the panel: Site → Email.
-- Used for every email the site sends (confirm address, new password) instead of the SMTP_ server variables.
-- The SMTP password is stored encrypted (with the server's JWT_SECRET) and is never sent back to the browser.
-- Run once, BEFORE restarting the backend:  psql ... -f sql/email-settings.sql   (safe to run twice)

CREATE TABLE IF NOT EXISTS site_settings (
  key        text PRIMARY KEY,           -- 'email'
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by integer REFERENCES admins (id) ON DELETE SET NULL
);
