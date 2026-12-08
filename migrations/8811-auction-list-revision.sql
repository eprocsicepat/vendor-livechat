-- Each list mutation publishes a monotonically increasing revision. Marking
-- rooms as well lets an invited vendor skip changes to unrelated RFQs.
CREATE TABLE IF NOT EXISTS auction_list_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  epoch TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  revision INTEGER NOT NULL
);
INSERT INTO auction_list_revision(id, revision) VALUES (1, 1)
ON CONFLICT(id) DO NOTHING;

CREATE TABLE IF NOT EXISTS auction_list_room_revision (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  revision INTEGER NOT NULL
) WITHOUT ROWID;

-- Centralize counter updates without storing an event log or writing a row per vendor.
CREATE VIEW IF NOT EXISTS auction_list_invalidations AS
SELECT auction_id FROM auction_list_room_revision WHERE 0;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_invalidate
INSTEAD OF INSERT ON auction_list_invalidations BEGIN
  UPDATE auction_list_revision SET revision = revision + 1 WHERE id = 1;
  INSERT INTO auction_list_room_revision(auction_id, revision)
  SELECT a.id, v.revision FROM auctions a JOIN auction_list_revision v ON v.id = 1
  WHERE a.id = NEW.auction_id
  ON CONFLICT(auction_id) DO UPDATE SET revision = excluded.revision;
END;

-- Existing totals triggers handle auction creation, bid counts and invitations
-- (including revocation and reinstatement) in the same transaction.
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_totals_insert AFTER INSERT ON auction_list_totals BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_totals_delete AFTER DELETE ON auction_list_totals BEGIN
  INSERT INTO auction_list_invalidations VALUES (OLD.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_totals_update AFTER UPDATE ON auction_list_totals
WHEN OLD.auction_id IS NOT NEW.auction_id OR OLD.bid_count IS NOT NEW.bid_count
  OR OLD.vendor_count IS NOT NEW.vendor_count BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
  INSERT INTO auction_list_invalidations SELECT OLD.auction_id WHERE OLD.auction_id IS NOT NEW.auction_id;
END;

-- The list includes all auction fields, including the deadline, pause state and version.
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_auction_update AFTER UPDATE ON auctions BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_rfq_update
AFTER UPDATE OF id, reference, title, specification ON auction_rfqs
WHEN OLD.id IS NOT NEW.id OR OLD.reference IS NOT NEW.reference OR OLD.title IS NOT NEW.title
  OR OLD.specification IS NOT NEW.specification BEGIN
  INSERT INTO auction_list_invalidations SELECT id FROM auctions WHERE rfq_id IN (OLD.id, NEW.id);
END;

-- These can change a vendor's list while the total counts stay the same.
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_assignment_update
AFTER UPDATE OF vendor_id, acknowledged_at ON auction_assignments
WHEN OLD.vendor_id IS NOT NEW.vendor_id OR OLD.acknowledged_at IS NOT NEW.acknowledged_at BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_bid_vendor AFTER UPDATE OF vendor_id ON auction_bids
WHEN OLD.vendor_id IS NOT NEW.vendor_id BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_revoked_vendor
AFTER UPDATE OF vendor_id ON auction_revoked_assignments WHEN OLD.vendor_id IS NOT NEW.vendor_id BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;

CREATE TRIGGER IF NOT EXISTS rfq_list_revision_hide AFTER INSERT ON auction_deletions BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_restore AFTER DELETE ON auction_deletions BEGIN
  INSERT INTO auction_list_invalidations VALUES (OLD.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_hidden_id AFTER UPDATE OF auction_id ON auction_deletions
WHEN OLD.auction_id IS NOT NEW.auction_id BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id), (OLD.auction_id);
END;
