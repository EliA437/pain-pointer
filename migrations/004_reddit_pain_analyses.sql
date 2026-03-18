CREATE TABLE IF NOT EXISTS reddit_pain_analyses (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL,
  niche_id       TEXT    NOT NULL,
  status         TEXT    DEFAULT 'pending',   -- pending | running | complete
  total_posts    INTEGER DEFAULT 0,
  analyzed_posts INTEGER DEFAULT 0,
  results        TEXT    DEFAULT '[]',        -- JSON array of pain points
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, niche_id)
);
