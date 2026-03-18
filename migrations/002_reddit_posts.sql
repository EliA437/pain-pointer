CREATE TABLE IF NOT EXISTS reddit_posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  niche_id     TEXT    NOT NULL,
  subreddit    TEXT    NOT NULL,
  post_id      TEXT    NOT NULL,
  title        TEXT,
  selftext     TEXT,
  score        INTEGER DEFAULT 0,
  num_comments INTEGER DEFAULT 0,
  created_utc  INTEGER,
  url          TEXT,
  scraped_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, niche_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_reddit_posts_niche
  ON reddit_posts (user_id, niche_id, scraped_at DESC);
