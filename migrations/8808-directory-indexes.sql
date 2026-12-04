CREATE INDEX IF NOT EXISTS idx_active_vendors_name
  ON users(name,id,username) WHERE role='vendor' AND status='active' AND removal_batch IS NULL;
CREATE INDEX IF NOT EXISTS idx_active_procurement_name
  ON users(name,id) WHERE role='procurement' AND status='active' AND removal_batch IS NULL;
CREATE INDEX IF NOT EXISTS idx_catalog_changes_vendor
  ON portal_vendor_catalog_changes(vendor_id,id DESC);
