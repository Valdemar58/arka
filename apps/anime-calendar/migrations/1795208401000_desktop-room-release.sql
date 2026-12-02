-- Up Migration
ALTER TABLE desktop_room_sources ADD COLUMN release_id TEXT;
ALTER TABLE desktop_room_sources ADD COLUMN release_title INTEGER;
-- Down Migration
ALTER TABLE desktop_room_sources DROP COLUMN release_title;
ALTER TABLE desktop_room_sources DROP COLUMN release_id;
