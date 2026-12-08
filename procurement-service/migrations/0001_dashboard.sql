CREATE TABLE snapshot (
 id TEXT PRIMARY KEY, manifest TEXT NOT NULL CHECK(json_valid(manifest)),
 coverage_from TEXT, coverage_to TEXT, extracted_on TEXT,
 complete INTEGER NOT NULL DEFAULT 0 CHECK(complete IN (0,1)),
 CHECK(complete=0 OR (coverage_from IS NOT NULL AND coverage_to IS NOT NULL AND extracted_on IS NOT NULL
 AND coverage_from<=coverage_to AND coverage_to<=extracted_on))
) STRICT;
CREATE TABLE published (id INTEGER PRIMARY KEY CHECK(id=1), snapshot_id TEXT NOT NULL REFERENCES snapshot(id)) STRICT;
CREATE TRIGGER publish_checked BEFORE INSERT ON published WHEN NOT EXISTS(SELECT 1 FROM snapshot WHERE id=NEW.snapshot_id AND complete=1)
 BEGIN SELECT RAISE(ABORT,'Unconfirmed SAP coverage'); END;
CREATE TRIGGER publish_update_checked BEFORE UPDATE ON published WHEN NOT EXISTS(SELECT 1 FROM snapshot WHERE id=NEW.snapshot_id AND complete=1)
 BEGIN SELECT RAISE(ABORT,'Unconfirmed SAP coverage'); END;
CREATE TABLE sap_vendor(version TEXT NOT NULL REFERENCES snapshot(id), vendor_id TEXT NOT NULL, vendor_name TEXT NOT NULL, PRIMARY KEY(version,vendor_id)) STRICT;
CREATE TABLE sap_po(version TEXT NOT NULL, po_no TEXT NOT NULL, po_item TEXT NOT NULL, vendor_id TEXT NOT NULL, po_date TEXT NOT NULL,
 sap_delivery_date TEXT, description TEXT, item_text TEXT, order_milli INTEGER NOT NULL, uom TEXT NOT NULL, sap_open_milli INTEGER,
 invoice_qty INTEGER, net_price INTEGER, net_value INTEGER NOT NULL, currency TEXT NOT NULL,
 PRIMARY KEY(version,po_no,po_item), FOREIGN KEY(version,vendor_id) REFERENCES sap_vendor(version,vendor_id)) STRICT;
CREATE INDEX po_supplier_date ON sap_po(version,vendor_id,po_date DESC,po_no DESC);
CREATE INDEX po_by_date ON sap_po(version,po_date DESC,po_no DESC);
CREATE TABLE sap_gr(version TEXT NOT NULL,po_no TEXT NOT NULL,po_item TEXT NOT NULL,source_row INTEGER NOT NULL,
 posting_date TEXT,movement TEXT NOT NULL,qty_order_milli INTEGER,order_uom TEXT,qty_entry_milli INTEGER,entry_uom TEXT,
 PRIMARY KEY(version,po_no,po_item,source_row), FOREIGN KEY(version,po_no,po_item) REFERENCES sap_po(version,po_no,po_item)) STRICT;
CREATE TABLE service_nonces(key_id TEXT NOT NULL,nonce TEXT NOT NULL,expires_at INTEGER NOT NULL,PRIMARY KEY(key_id,nonce)) STRICT;
CREATE INDEX nonces_expire ON service_nonces(expires_at);
