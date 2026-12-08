-- 8811 covers RFQ metadata, visibility, invitations, bid counts and bid ownership.
-- Track the remaining inputs to the staff dashboard without invalidating RFQ lists.
CREATE TABLE IF NOT EXISTS auction_dashboard_revision (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0
);
INSERT INTO auction_dashboard_revision(id) VALUES(1) ON CONFLICT(id) DO NOTHING;

CREATE TRIGGER IF NOT EXISTS dashboard_rank_bid_update AFTER UPDATE ON auction_bids
WHEN OLD.id IS NOT NEW.id OR OLD.amount IS NOT NEW.amount OR OLD.created_at IS NOT NEW.created_at OR OLD.rowid IS NOT NEW.rowid
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

-- Bid tax is taken from the event with the bid's ID; replacement/import can
-- create that association even if the original event did not exist.
CREATE TRIGGER IF NOT EXISTS dashboard_rank_event_insert AFTER INSERT ON auction_events
WHEN EXISTS(SELECT 1 FROM auction_bids WHERE id=NEW.id)
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_event_delete AFTER DELETE ON auction_events
WHEN json_extract(CASE WHEN json_valid(OLD.detail) THEN OLD.detail END,'$.taxMode') IS 'non_ppn'
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_event_update AFTER UPDATE OF id,detail ON auction_events
WHEN (json_extract(CASE WHEN json_valid(OLD.detail) THEN OLD.detail END,'$.taxMode') IS 'non_ppn')
  IS NOT (json_extract(CASE WHEN json_valid(NEW.detail) THEN NEW.detail END,'$.taxMode') IS 'non_ppn')
  OR (OLD.id IS NOT NEW.id AND (
    json_extract(CASE WHEN json_valid(OLD.detail) THEN OLD.detail END,'$.taxMode') IS 'non_ppn'
    OR json_extract(CASE WHEN json_valid(NEW.detail) THEN NEW.detail END,'$.taxMode') IS 'non_ppn'))
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

-- INSERT also covers SQLite INSERT OR REPLACE; ordinary status/name checks
-- during authentication do not write to the dashboard revision.
CREATE TRIGGER IF NOT EXISTS dashboard_rank_user_insert AFTER INSERT ON users
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_user_update AFTER UPDATE OF id,name ON users
WHEN OLD.id IS NOT NEW.id OR OLD.name IS NOT NEW.name
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_rfq_insert AFTER INSERT ON auction_rfqs
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

CREATE TRIGGER IF NOT EXISTS dashboard_rank_report_insert AFTER INSERT ON auction_reports
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_report_delete AFTER DELETE ON auction_reports
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_report_update AFTER UPDATE OF auction_id,closed_at ON auction_reports
WHEN OLD.auction_id IS NOT NEW.auction_id OR OLD.closed_at IS NOT NEW.closed_at
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_result_insert AFTER INSERT ON auction_report_results
WHEN NEW.amount IS NOT NULL OR EXISTS(SELECT 1 FROM auction_bids WHERE auction_id=NEW.auction_id AND vendor_id=NEW.vendor_id)
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_result_delete AFTER DELETE ON auction_report_results
WHEN OLD.amount IS NOT NULL
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_result_update AFTER UPDATE OF auction_id,vendor_id,amount ON auction_report_results
WHEN OLD.amount IS NOT NEW.amount OR ((OLD.amount IS NOT NULL OR NEW.amount IS NOT NULL)
  AND (OLD.auction_id IS NOT NEW.auction_id OR OLD.vendor_id IS NOT NEW.vendor_id))
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
