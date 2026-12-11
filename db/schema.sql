-- SWARF leaderboard. Applied once to the Neon database behind DATABASE_URL.
-- A player is an anonymous install: `id` is a random secret kept in the browser
-- and only ever sent when posting; `tag` is its public fingerprint.
CREATE TABLE IF NOT EXISTS players (
  id         uuid PRIMARY KEY,
  tag        text NOT NULL UNIQUE,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Best score per player per shift, challenge multiplier included.
CREATE TABLE IF NOT EXISTS scores (
  player_id uuid     NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  shift     smallint NOT NULL CHECK (shift BETWEEN 1 AND 8),
  score     integer  NOT NULL CHECK (score BETWEEN 1 AND 1438),
  tier      smallint NOT NULL CHECK (tier BETWEEN 0 AND 4),
  at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, shift)
);
CREATE INDEX IF NOT EXISTS scores_board ON scores (shift, score DESC, at);
