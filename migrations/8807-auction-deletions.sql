CREATE TABLE IF NOT EXISTS auction_deletions (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id),
  deleted_by TEXT NOT NULL,
  deleted_at INTEGER NOT NULL
);

CREATE VIEW IF NOT EXISTS visible_auctions AS
SELECT a.* FROM auctions a
WHERE NOT EXISTS (SELECT 1 FROM auction_deletions d WHERE d.auction_id=a.id);
