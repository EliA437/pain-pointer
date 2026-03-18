CREATE TABLE IF NOT EXISTS reddit_trends (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  platform    TEXT      NOT NULL DEFAULT 'reddit',
  subreddit   TEXT      NOT NULL,
  period      TEXT      NOT NULL,        -- e.g. '30d', '7d'
  scraped_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  data        TEXT      NOT NULL         -- JSON blob from the scraper
);

CREATE INDEX IF NOT EXISTS idx_reddit_trends_lookup
  ON reddit_trends (subreddit, period, scraped_at DESC);
