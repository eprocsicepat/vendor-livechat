CREATE TABLE IF NOT EXISTS vendor_supplier_map (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 supplier_code TEXT NOT NULL CHECK(length(supplier_code) BETWEEN 1 AND 20 AND supplier_code NOT GLOB '*[^0-9]*')
) STRICT;
