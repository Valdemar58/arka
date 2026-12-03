-- Up Migration
ALTER TABLE users ADD COLUMN is_moderator INTEGER NOT NULL DEFAULT 0;
-- Down Migration
ALTER TABLE users DROP COLUMN is_moderator;
