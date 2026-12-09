UPDATE portal_catalog
SET record=json_set(record,'$.itemName',upper(json_extract(record,'$.itemName')))
WHERE kind='barang' AND json_extract(record,'$.itemName') <> upper(json_extract(record,'$.itemName'));
