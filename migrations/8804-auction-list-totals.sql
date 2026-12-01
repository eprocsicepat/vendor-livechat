-- Staff poll this list frequently. Keep exact totals with the source change
-- in the same transaction, including invitation revocations and reinstatements.
CREATE TABLE IF NOT EXISTS auction_list_totals (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  bid_count INTEGER NOT NULL DEFAULT 0,
  vendor_count INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS auction_list_init AFTER INSERT ON auctions BEGIN
  INSERT INTO auction_list_totals(auction_id) VALUES (NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS auction_list_bid_insert AFTER INSERT ON auction_bids BEGIN
  UPDATE auction_list_totals SET bid_count = bid_count + 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_bid_delete AFTER DELETE ON auction_bids BEGIN
  UPDATE auction_list_totals SET bid_count = bid_count - 1 WHERE auction_id = OLD.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_bid_move AFTER UPDATE OF auction_id ON auction_bids
WHEN OLD.auction_id <> NEW.auction_id BEGIN
  UPDATE auction_list_totals SET bid_count = bid_count - 1 WHERE auction_id = OLD.auction_id;
  UPDATE auction_list_totals SET bid_count = bid_count + 1 WHERE auction_id = NEW.auction_id;
END;

-- Every revoked row has a composite foreign key to its assignment, so the
-- active invitation count is the number of assignments minus revoked rows.
CREATE TRIGGER IF NOT EXISTS auction_list_invite_insert AFTER INSERT ON auction_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_invite_delete AFTER DELETE ON auction_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = OLD.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_invite_move AFTER UPDATE OF auction_id ON auction_assignments
WHEN OLD.auction_id <> NEW.auction_id BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = OLD.auction_id;
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_revoke_insert AFTER INSERT ON auction_revoked_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_revoke_delete AFTER DELETE ON auction_revoked_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = OLD.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_revoke_move AFTER UPDATE OF auction_id ON auction_revoked_assignments
WHEN OLD.auction_id <> NEW.auction_id BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = OLD.auction_id;
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = NEW.auction_id;
END;

INSERT INTO auction_list_totals(auction_id, bid_count, vendor_count)
SELECT a.id,
       (SELECT count(*) FROM auction_bids b WHERE b.auction_id = a.id),
       (SELECT count(*) FROM auction_current_assignments v WHERE v.auction_id = a.id)
FROM auctions a WHERE 1
ON CONFLICT(auction_id) DO UPDATE SET
  bid_count = excluded.bid_count, vendor_count = excluded.vendor_count
WHERE bid_count <> excluded.bid_count OR vendor_count <> excluded.vendor_count;
