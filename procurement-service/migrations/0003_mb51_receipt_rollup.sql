-- Cache the ordered MB51 evidence, never the day-dependent SLA classification.
-- A missing key always falls back to sap_gr (including new or corrected receipts).
CREATE TABLE mb51_receipt_rollup (
  version TEXT NOT NULL, po_no TEXT NOT NULL, po_item TEXT NOT NULL,
  receipts TEXT NOT NULL,
  PRIMARY KEY (version,po_no,po_item)
) STRICT, WITHOUT ROWID;

CREATE VIEW mb51_uncached_receipts AS
-- Bound the input before aggregating. A text byte can expand to six bytes
-- when escaped in JSON; 96 bytes cover two signed integers, nulls, punctuation
-- and quotes per receipt. Very large groups stay on the canonical read path.
WITH eligible AS (
  SELECT g.version,g.po_no,g.po_item FROM sap_gr g
  WHERE NOT EXISTS (SELECT 1 FROM mb51_receipt_rollup r
    WHERE r.version=g.version AND r.po_no=g.po_no AND r.po_item=g.po_item)
  GROUP BY g.version,g.po_no,g.po_item
  HAVING 2 + sum(96 + 6 * (
    coalesce(length(CAST(g.posting_date AS BLOB)),0) + length(CAST(g.movement AS BLOB)) +
    coalesce(length(CAST(g.order_uom AS BLOB)),0) + coalesce(length(CAST(g.entry_uom AS BLOB)),0)
  )) <= 1048576
)
SELECT e.version,e.po_no,e.po_item,
  json_group_array(json_array(g.posting_date,g.movement,g.qty_order_milli,g.order_uom,
    g.qty_entry_milli,g.entry_uom) ORDER BY g.posting_date,g.source_row) AS receipts
FROM eligible e CROSS JOIN sap_gr g
  ON g.version=e.version AND g.po_no=e.po_no AND g.po_item=e.po_item
GROUP BY e.version,e.po_no,e.po_item;

CREATE TRIGGER mb51_receipt_insert AFTER INSERT ON sap_gr BEGIN
  DELETE FROM mb51_receipt_rollup WHERE (version,po_no,po_item)=(NEW.version,NEW.po_no,NEW.po_item);
END;
CREATE TRIGGER mb51_receipt_delete AFTER DELETE ON sap_gr BEGIN
  DELETE FROM mb51_receipt_rollup WHERE (version,po_no,po_item)=(OLD.version,OLD.po_no,OLD.po_item);
END;
CREATE TRIGGER mb51_receipt_update AFTER UPDATE ON sap_gr BEGIN
  DELETE FROM mb51_receipt_rollup WHERE (version,po_no,po_item)=(OLD.version,OLD.po_no,OLD.po_item);
  DELETE FROM mb51_receipt_rollup WHERE (version,po_no,po_item)=(NEW.version,NEW.po_no,NEW.po_item);
END;

-- Copies at most 1 MiB of evidence per item. Larger groups keep using sap_gr.
-- The primary production import loads SAP rows before setting the snapshot pointer.
CREATE TRIGGER mb51_publish_insert AFTER INSERT ON published BEGIN
  INSERT INTO mb51_receipt_rollup
    SELECT * FROM mb51_uncached_receipts WHERE version=NEW.snapshot_id;
END;
CREATE TRIGGER mb51_publish_update AFTER UPDATE OF snapshot_id ON published BEGIN
  INSERT INTO mb51_receipt_rollup
    SELECT * FROM mb51_uncached_receipts WHERE version=NEW.snapshot_id;
END;
CREATE TRIGGER mb51_source_insert AFTER INSERT ON procurement_dashboard_source BEGIN
  INSERT INTO mb51_receipt_rollup
    SELECT * FROM mb51_uncached_receipts WHERE version=NEW.snapshot_id;
END;
CREATE TRIGGER mb51_source_update AFTER UPDATE OF snapshot_id ON procurement_dashboard_source BEGIN
  INSERT INTO mb51_receipt_rollup
    SELECT * FROM mb51_uncached_receipts WHERE version=NEW.snapshot_id;
END;

INSERT INTO mb51_receipt_rollup
SELECT * FROM mb51_uncached_receipts
WHERE version IN (SELECT snapshot_id FROM published UNION SELECT snapshot_id FROM procurement_dashboard_source);
