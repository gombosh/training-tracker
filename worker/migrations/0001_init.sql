-- Every save is a new row, so older versions can be recovered.
CREATE TABLE IF NOT EXISTS saves (
  rev      INTEGER PRIMARY KEY,
  data     TEXT NOT NULL,
  saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
