// The existing integration table persists each pending Drive file ID across retries.
// Only PDFs accepted by this delivery flow are enqueued.
const keyPrefix = 'google_drive_bid_pdf:';
const pendingPattern = keyPrefix + '*';
const chunkSize = 512 * 1024;

export async function appendBidDocument(statements, db, bidId, filename, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunked = bytes.length > chunkSize;
  // Hex bindings avoid D1's JSON number-array expansion for multi-megabyte PDFs.
  statements.push(db.prepare(
    'INSERT INTO auction_bid_documents(bid_id,filename,local_pdf) SELECT ?,?,unhex(?) WHERE changes()>0'
  ).bind(bidId, filename, chunked ? '00' : bytes.toHex()));
  if (chunked) {
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const part = bytes.subarray(offset, offset + chunkSize);
      statements.push(db.prepare(
        'INSERT INTO auction_document_chunks(bid_id,part,content) SELECT ?,?,unhex(?) WHERE changes()>0'
      ).bind(bidId, offset / chunkSize, part.toHex()));
    }
  }
  statements.push(db.prepare(
    "INSERT INTO vdp_integrations(name,value,iv,updated_at) SELECT ?,'','',? WHERE changes()>0"
  ).bind(keyPrefix + bidId, Date.now()));
}

export async function readLocalBidPdf(db, doc) {
  if (doc.local_pdf == null) return null;
  const bytes = new Uint8Array(doc.local_pdf);
  if (bytes.length !== 1 || bytes[0] !== 0) return new Blob([bytes], {type: 'application/pdf'});
  // One snapshot: a concurrent archive can release chunks only before or after this read.
  const {results} = await db.prepare(
    'SELECT part,hex(content) AS data FROM auction_document_chunks WHERE bid_id=? ORDER BY part'
  ).bind(doc.bid_id).all();
  if (!results.length) return null;
  if (results.some((row, index) => row.part !== index)) throw new Error('Potongan PDF belum lengkap.');
  return new Blob(results.map(row => Uint8Array.fromHex(row.data)), {type: 'application/pdf'});
}

export function pendingPdfCount(db) {
  return db.prepare('SELECT count(*) AS total FROM vdp_integrations WHERE name GLOB ?').bind(pendingPattern).first('total');
}

export async function pendingBidPdfs(db, bidId) {
  if (bidId) {
    const row = await db.prepare('SELECT name,value FROM vdp_integrations WHERE name=?').bind(keyPrefix + bidId).first();
    return row ? [row] : [];
  }
  const {results} = await db.prepare(
    'SELECT name,value FROM vdp_integrations WHERE name GLOB ? ORDER BY updated_at,name LIMIT 4'
  ).bind(pendingPattern).all();
  return results;
}

export async function archiveBidPdf(db, row, drive, suppliedFile) {
  const bidId = row.name.slice(keyPrefix.length);
  const doc = await db.prepare(
    'SELECT bid_id,filename,local_pdf FROM auction_bid_documents WHERE bid_id=? AND drive_id IS NULL'
  ).bind(bidId).first();
  if (!doc) {
    // A completed archive or a removed document needs no further retries.
    await db.prepare('DELETE FROM vdp_integrations WHERE name=? AND NOT EXISTS (SELECT 1 FROM auction_bid_documents WHERE bid_id=? AND drive_id IS NULL)')
      .bind(row.name, bidId).run();
    return;
  }
  let driveId = row.value;
  if (!driveId) {
    const generated = await drive.generateId();
    // Concurrent retries must use the same ID, including after an ambiguous upload response.
    const reserved = await db.prepare(
      "UPDATE vdp_integrations SET value=CASE WHEN value='' THEN ? ELSE value END WHERE name=? RETURNING value"
    ).bind(generated, row.name).first();
    if (!reserved) return;
    driveId = reserved.value;
  }
  const pdf = suppliedFile || await readLocalBidPdf(db, doc);
  if (!pdf) throw new Error('Salinan lokal PDF belum dapat dibaca.');
  await drive.uploadVerified(pdf, doc.filename, driveId);
  await db.batch([
    db.prepare('UPDATE auction_bid_documents SET drive_id=?,local_pdf=NULL WHERE bid_id=? AND drive_id IS NULL')
      .bind(driveId, bidId),
    db.prepare('DELETE FROM auction_document_chunks WHERE bid_id=? AND EXISTS (SELECT 1 FROM auction_bid_documents WHERE bid_id=? AND drive_id=?)')
      .bind(bidId, bidId, driveId),
    db.prepare('DELETE FROM vdp_integrations WHERE name=? AND value=? AND EXISTS (SELECT 1 FROM auction_bid_documents WHERE bid_id=? AND drive_id=?)')
      .bind(row.name, driveId, bidId, driveId),
  ]);
}
