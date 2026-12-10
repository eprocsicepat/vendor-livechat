-- One restricted window per RFQ. Its creation, access list, badge and history
-- commit together. The previous final report stays available to other invitees.
CREATE TABLE auction_extensions (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id),
  event_id TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  started_at INTEGER NOT NULL,
  deadline INTEGER NOT NULL CHECK(deadline > started_at),
  previous_closed_at INTEGER NOT NULL,
  previous_close_method TEXT NOT NULL,
  vendor_ids TEXT NOT NULL CHECK(json_type(vendor_ids)='array')
);

CREATE VIEW auction_bidding_assignments AS
SELECT av.auction_id,av.vendor_id,av.acknowledged_at
FROM auction_current_assignments av
WHERE NOT EXISTS (SELECT 1 FROM auction_extensions x WHERE x.auction_id=av.auction_id
  AND av.vendor_id NOT IN (SELECT value FROM json_each(x.vendor_ids)));

CREATE TABLE auction_previous_reports (
  extension_id TEXT PRIMARY KEY REFERENCES auction_events(id),
  auction_id TEXT NOT NULL REFERENCES auctions(id),
  reference TEXT NOT NULL, title TEXT NOT NULL, specification TEXT NOT NULL,
  rfq_version INTEGER NOT NULL, currency TEXT NOT NULL, closed_at INTEGER NOT NULL
);
CREATE TABLE auction_previous_report_results (
  extension_id TEXT NOT NULL REFERENCES auction_previous_reports(extension_id), vendor_id TEXT NOT NULL,
  vendor_name TEXT NOT NULL, rank INTEGER, amount INTEGER, bid_count INTEGER NOT NULL, acknowledged_at INTEGER,
  PRIMARY KEY(extension_id,vendor_id)
);

CREATE TRIGGER auction_start_extension AFTER INSERT ON auction_extensions BEGIN
  INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
    VALUES(NEW.event_id,NEW.auction_id,NEW.actor_id,'restricted_extension',NEW.started_at,
      json_object('deadline',NEW.deadline,'previousClosedAt',NEW.previous_closed_at,'vendorIds',json(NEW.vendor_ids)));
  INSERT INTO auction_previous_reports
    SELECT NEW.event_id,r.auction_id,r.reference,r.title,r.specification,r.rfq_version,r.currency,r.closed_at
    FROM auction_reports r WHERE r.auction_id=NEW.auction_id;
  INSERT INTO auction_previous_report_results
    SELECT NEW.event_id,s.vendor_id,s.vendor_name,s.rank,s.amount,s.bid_count,s.acknowledged_at
    FROM auction_report_results s WHERE s.auction_id=NEW.auction_id;
  UPDATE auctions SET status='live',status_actor_id=NEW.actor_id,deadline=NEW.deadline,
    paused_remaining_ms=NULL,close_method='hard' WHERE id=NEW.auction_id;
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id)
    SELECT 'vendor:'||value,NEW.auction_id,NEW.auction_id FROM json_each(NEW.vendor_ids);
END;

-- Check the audience again at commit time, including after a slow PDF upload.
CREATE TRIGGER auction_extension_bid_guard BEFORE INSERT ON auction_bids
WHEN EXISTS (SELECT 1 FROM auction_extensions x WHERE x.auction_id=NEW.auction_id
  AND (x.deadline<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
    OR NEW.vendor_id NOT IN (SELECT value FROM json_each(x.vendor_ids))))
BEGIN
  SELECT RAISE(ABORT,'Auction tidak aktif untuk vendor ini.');
END;

CREATE TRIGGER auction_extension_revoke AFTER INSERT ON auction_revoked_assignments
WHEN EXISTS (SELECT 1 FROM auction_extensions WHERE auction_id=NEW.auction_id)
BEGIN
  UPDATE auction_extensions SET vendor_ids=(SELECT json_group_array(value) FROM json_each(vendor_ids)
    WHERE value<>NEW.vendor_id) WHERE auction_id=NEW.auction_id;
END;

-- Free the single current report slot before the existing close trigger
-- regenerates it from every bid. Only the temporary access list expires.
CREATE TRIGGER auction_finish_extension BEFORE UPDATE OF status ON auctions
WHEN NEW.status='closed' AND OLD.status='live' AND EXISTS (
  SELECT 1 FROM auction_extensions WHERE auction_id=NEW.id)
BEGIN
  DELETE FROM auction_report_results WHERE auction_id=NEW.id;
  DELETE FROM auction_reports WHERE auction_id=NEW.id;
END;

CREATE TRIGGER auction_clear_extension AFTER UPDATE OF status ON auctions
WHEN NEW.status='closed' AND OLD.status='live' AND EXISTS (
  SELECT 1 FROM auction_extensions WHERE auction_id=NEW.id)
BEGIN
  UPDATE auctions SET close_method=(SELECT previous_close_method FROM auction_extensions WHERE auction_id=NEW.id)
    WHERE id=NEW.id;
  DELETE FROM auction_extensions WHERE auction_id=NEW.id;
END;
