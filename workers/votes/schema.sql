-- Community Map votes. Run once in the D1 console (or with wrangler d1 execute).
-- No names, emails or addresses are stored. A voter is a one-way hash of a
-- random id kept in the visitor's browser, so a vote can be changed but not
-- traced back to a person. IP addresses are only used, hashed with a salt
-- that changes daily, to cap votes per network per day, and those rows are
-- deleted after two days.

CREATE TABLE IF NOT EXISTS votes (
  rkey  TEXT NOT NULL,      -- resource key: state|council|name|town, lower case
  st    TEXT NOT NULL,      -- state code, for fast per-state reads
  voter TEXT NOT NULL,      -- hash of the browser's random id
  v     INTEGER NOT NULL,   -- 1 useful, -1 not useful
  ts    INTEGER NOT NULL,   -- unix seconds of the latest change
  PRIMARY KEY (rkey, voter)
);
CREATE INDEX IF NOT EXISTS votes_st ON votes (st);

-- Rows whose votes are paused (spam, a pile-on). Paused rows keep the
-- starting order and show no vote buttons.
CREATE TABLE IF NOT EXISTS paused (
  rkey   TEXT PRIMARY KEY,
  st     TEXT NOT NULL,
  note   TEXT NOT NULL DEFAULT '',
  ts     INTEGER NOT NULL
);

-- Daily cap per network. iph is a hash of the IP with that day's salt.
CREATE TABLE IF NOT EXISTS limits (
  iph  TEXT NOT NULL,
  day  TEXT NOT NULL,
  n    INTEGER NOT NULL,
  PRIMARY KEY (iph, day)
);
