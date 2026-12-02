-- Increment a staff counter and the affected vendor's counter on each discussion change.
CREATE TABLE IF NOT EXISTS auction_discussion_revisions (
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (auction_id, viewer_id)
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS auction_discussion_revision_insert
AFTER INSERT ON auction_questions
BEGIN
  INSERT INTO auction_discussion_revisions(auction_id,viewer_id,revision)
    VALUES (NEW.auction_id,'',1),(NEW.auction_id,NEW.vendor_id,1)
    ON CONFLICT (auction_id,viewer_id) DO UPDATE SET revision=revision+1;
END;

CREATE TRIGGER IF NOT EXISTS auction_discussion_revision_answer
AFTER UPDATE OF question,answer,answered_at ON auction_questions WHEN NEW.question IS NOT OLD.question OR NEW.answer IS NOT OLD.answer OR NEW.answered_at IS NOT OLD.answered_at
BEGIN
  INSERT INTO auction_discussion_revisions(auction_id,viewer_id,revision)
    VALUES (NEW.auction_id,'',1),(NEW.auction_id,NEW.vendor_id,1)
    ON CONFLICT (auction_id,viewer_id) DO UPDATE SET revision=revision+1;
END;
