-- RFQ lines use the catalog item code. The catalog record ID is independent.
CREATE INDEX IF NOT EXISTS idx_barang_rfq_item_code
  ON portal_catalog(json_extract(record,'$.itemCode')) WHERE kind='barang';

-- One row per Live RFQ that actually differs, for previews and write-through updates.
-- A missing or ambiguous catalog match keeps the last effective specification.
CREATE VIEW IF NOT EXISTS auction_live_item_spec_updates AS
WITH live_sources AS (
  SELECT a.id AS auction_id, r.id AS rfq_id, r.specification AS original,
         instr(r.specification, char(10)||'%%RA-DATA%%') AS marker
    FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
   WHERE a.status='live' AND a.deadline > (julianday('now')-2440587.5)*86400000
), payloads AS (
  SELECT auction_id, rfq_id, substr(original,1,marker-1+length(char(10)||'%%RA-DATA%%')) AS prefix,
         substr(original,marker+length(char(10)||'%%RA-DATA%%')) AS payload
    FROM live_sources WHERE marker>0
), lines AS (
  SELECT p.*, item.key AS position, item.type AS item_type,
         CASE WHEN item.type='object' THEN item.value ELSE '{}' END AS item
    FROM payloads p, json_each(CASE WHEN json_valid(p.payload) THEN p.payload ELSE '{}' END,'$.items') item
   WHERE CASE WHEN json_valid(p.payload) THEN json_type(p.payload,'$.items') END='array'
), resolved AS (
  SELECT l.*, json_extract(l.item,'$.code') AS code,
         CASE WHEN json_type(c.record,'$.specification')='text'
              THEN json_extract(c.record,'$.specification') END AS catalog_spec
    FROM lines l LEFT JOIN portal_catalog c
      ON c.kind='barang' AND json_type(l.item,'$.code')='text' AND json_extract(l.item,'$.code')<>''
     AND json_extract(c.record,'$.itemCode')=json_extract(l.item,'$.code')
     AND NOT EXISTS (SELECT 1 FROM portal_catalog other
                      WHERE other.kind='barang' AND other.rowid<>c.rowid
                        AND json_extract(other.record,'$.itemCode')=json_extract(l.item,'$.code'))
), compared AS (
  SELECT *, catalog_spec IS NOT NULL AND catalog_spec IS NOT json_extract(item,'$.spec') AS differs
    FROM resolved
)
SELECT auction_id, rfq_id, json_group_array(code) FILTER (WHERE differs) AS changed_codes,
       prefix || json_set(payload,'$.items',json('[' || group_concat(
         CASE WHEN differs THEN json_set(item,'$.spec',catalog_spec) ELSE item END,
         ',' ORDER BY position) || ']')) AS specification
  FROM compared GROUP BY auction_id,rfq_id
HAVING max(differs) AND min(item_type='object');

CREATE TRIGGER IF NOT EXISTS auction_specs_on_catalog_insert
AFTER INSERT ON portal_catalog WHEN NEW.kind='barang' BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND json_extract(NEW.record,'$.itemCode') IN (SELECT value FROM json_each(u.changed_codes));
END;

CREATE TRIGGER IF NOT EXISTS auction_specs_on_catalog_update
AFTER UPDATE OF record ON portal_catalog WHEN NEW.kind='barang' AND (
  json_extract(NEW.record,'$.itemCode') IS NOT json_extract(OLD.record,'$.itemCode')
  OR json_extract(NEW.record,'$.specification') IS NOT json_extract(OLD.record,'$.specification')
) BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND EXISTS (SELECT 1 FROM json_each(u.changed_codes)
     WHERE value IN (json_extract(NEW.record,'$.itemCode'),json_extract(OLD.record,'$.itemCode')));
END;

CREATE TRIGGER IF NOT EXISTS auction_specs_on_live_insert
AFTER INSERT ON auctions WHEN NEW.status='live' BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND u.auction_id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS auction_specs_on_go_live
AFTER UPDATE OF status ON auctions WHEN NEW.status='live' AND OLD.status<>'live' BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND u.auction_id=NEW.id;
END;

-- Bring RFQs already open at rollout up to date once; rerunning is a no-op.
UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
 WHERE auction_rfqs.id=u.rfq_id;
