CREATE TABLE IF NOT EXISTS reddit_top_themes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  niche_id     TEXT    NOT NULL,
  subreddits   TEXT    NOT NULL,
  result_json  TEXT    NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_top_themes_lookup
  ON reddit_top_themes (user_id, niche_id, created_at DESC);
