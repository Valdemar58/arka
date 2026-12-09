-- Up Migration
ALTER TABLE group_polls ADD COLUMN single_choice INTEGER NOT NULL DEFAULT 0;
ALTER TABLE group_polls ADD COLUMN ballot_submit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE group_polls ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shared_list_items ADD COLUMN group_dropped INTEGER NOT NULL DEFAULT 0;
CREATE TABLE shared_list_avatars (
  list_id BIGINT PRIMARY KEY REFERENCES shared_lists(id) ON DELETE CASCADE,
  image BYTEA NOT NULL,
  revision BIGINT NOT NULL
);
-- Down Migration
DROP TABLE shared_list_avatars;
ALTER TABLE shared_list_items DROP COLUMN group_dropped;
ALTER TABLE group_polls DROP COLUMN cancelled;
ALTER TABLE group_polls DROP COLUMN ballot_submit;
ALTER TABLE group_polls DROP COLUMN single_choice;
