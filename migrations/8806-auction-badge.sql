CREATE TABLE IF NOT EXISTS auction_badge_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  audience TEXT NOT NULL,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  UNIQUE(audience, source_id)
);
CREATE INDEX IF NOT EXISTS auction_badge_lookup ON auction_badge_events(audience, seq);
CREATE TABLE IF NOT EXISTS auction_badge_reads (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  audience TEXT NOT NULL,
  seen INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS auction_badge_bid AFTER INSERT ON auction_bids BEGIN
  INSERT INTO auction_badge_events(audience,auction_id,source_id) VALUES ('staff',NEW.auction_id,NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_invite AFTER INSERT ON auction_assignments
WHEN (SELECT status FROM auctions WHERE id=NEW.auction_id)<>'draft' BEGIN
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id) VALUES ('vendor:'||NEW.vendor_id,NEW.auction_id,NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_publish AFTER UPDATE OF status ON auctions
WHEN OLD.status='draft' AND NEW.status='live' BEGIN
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id)
    SELECT 'vendor:'||vendor_id,NEW.id,NEW.id FROM auction_current_assignments WHERE auction_id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_revoke AFTER INSERT ON auction_revoked_assignments BEGIN
  DELETE FROM auction_badge_events WHERE audience='vendor:'||NEW.vendor_id AND source_id=NEW.auction_id;
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_reinvite AFTER DELETE ON auction_revoked_assignments
WHEN (SELECT status FROM auctions WHERE id=OLD.auction_id)<>'draft' BEGIN
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id) VALUES ('vendor:'||OLD.vendor_id,OLD.auction_id,OLD.auction_id);
END;
