-- Migration 001: per-user preferences
-- Stores pinned socials and open tabs as a JSON blob, one row per user.

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id   INTEGER PRIMARY KEY,
  data      TEXT    NOT NULL DEFAULT '{}',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
