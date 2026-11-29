-- Procurement catalog. Account and auction invitation records remain in their original tables.
CREATE TABLE IF NOT EXISTS portal_catalog (
  kind TEXT NOT NULL CHECK (kind IN ('barang','alamat','vendor')),
  id TEXT NOT NULL,
  record TEXT NOT NULL CHECK (json_valid(record)),
  PRIMARY KEY (kind, id)
);

CREATE TABLE IF NOT EXISTS portal_vendor_catalog_changes (
  id INTEGER PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);
