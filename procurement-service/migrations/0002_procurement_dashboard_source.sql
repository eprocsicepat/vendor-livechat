CREATE TABLE procurement_dashboard_source (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  snapshot_id TEXT NOT NULL REFERENCES snapshot(id),
  selected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
