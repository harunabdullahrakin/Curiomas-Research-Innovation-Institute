ALTER TABLE allowed_users ADD COLUMN access_role TEXT;
ALTER TABLE allowed_users ADD COLUMN access_grants TEXT NOT NULL DEFAULT '[]';
ALTER TABLE allowed_users ADD COLUMN invited_by TEXT;
ALTER TABLE allowed_users ADD COLUMN accepted_at TEXT;
ALTER TABLE allowed_users ADD COLUMN access_revision INTEGER NOT NULL DEFAULT 0;
