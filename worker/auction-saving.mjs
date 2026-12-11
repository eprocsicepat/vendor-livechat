import { rankedAuctionBids } from './dashboard-query.mjs';

// Compare the first and last surviving submissions. A withdrawn bid can still
// have an audit event, so the authoritative set of IDs comes from auction_bids.
export async function readAuctionSaving(db, filters, limit, offset) {
  const bindings = [];
  function matches(value, columns) {
    if (!value) return '1';
    const pattern = '?' + bindings.push(value);
    return '(' + columns.map(column => `instr(lower(${column}),lower(${pattern})) > 0`).join(' OR ') + ')';
  }
  const creatorFilter = matches(filters.creator, ['c.name']);
  const vendorFilter = matches(filters.vendor, ['vendor']);
  const rfqFilter = matches(filters.rfq, ['r.reference', 'r.title']);
  const itemFilter = matches(filters.item, ['itemCode', 'itemName']);
  const searchFilter = matches(filters.q, ['creator', 'reference', 'title', 'vendor', 'itemCode', 'itemName']);
  // Room-wide filters can narrow the ranking input. Vendor and item filters
  // must only be applied after all competing vendors have been ranked.
  const needsRanking = filters.rank1 || filters.grouped;
  const limitParam = '?' + (bindings.length + 1), offsetParam = '?' + (bindings.length + 2);
  const rowFields = 'm.creator,m.reference,m.title,m.vendor,m.itemCode,m.itemName,m.initialPrice,m.finalPrice,m.quantity,m.unitSaving,m.percentSaving,m.totalSaving';
  const order = 'm.createdAt DESC,m.auctionId,m.vendor,m.vendorId,m.itemCode,m.itemName';
  const sql = `WITH accessible AS (
    SELECT a.id,a.created_at AS createdAt,c.name AS creator,r.reference,r.title
    FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
    JOIN users c ON c.id=r.created_by
    WHERE a.currency='IDR' AND ${creatorFilter} AND ${rfqFilter}
  ), ${needsRanking ? rankedAuctionBids + ',' : ''} submissions AS (
    SELECT a.id AS auctionId,b.vendor_id AS vendorId,a.createdAt,a.creator,a.reference,a.title,v.name AS vendor,
      ${needsRanking ? 'b.position' : 'NULL'} AS position
    FROM accessible a JOIN ${needsRanking ? 'ranked' : 'auction_bids'} b ON b.auction_id=a.id
    JOIN users v ON v.id=b.vendor_id
    WHERE ${filters.rank1 ? 'b.position=1' : '1'}
    GROUP BY a.id,b.vendor_id
  ), endpoints AS (
    SELECT s.auctionId,s.vendorId,'first' AS side,(SELECT b.id FROM auction_bids b
      WHERE b.auction_id=s.auctionId AND b.vendor_id=s.vendorId ORDER BY b.created_at,b.rowid LIMIT 1) AS bidId
    FROM submissions s
    UNION ALL
    SELECT s.auctionId,s.vendorId,'last',(SELECT b.id FROM auction_bids b
      WHERE b.auction_id=s.auctionId AND b.vendor_id=s.vendorId ORDER BY b.created_at DESC,b.rowid DESC LIMIT 1)
    FROM submissions s
  ), lines AS (
    SELECT ep.auctionId,ep.vendorId,ep.side,
      nullif(trim(j.value->>'$.code'),'') AS code,nullif(trim(j.value->>'$.name'),'') AS name,
      upper(trim(coalesce(j.value->>'$.uom',''))) AS uom,
      CASE WHEN json_type(j.value,'$.unitPrice')='integer' AND (j.value->>'$.unitPrice')>=0 THEN j.value->>'$.unitPrice' END AS price,
      CASE WHEN json_type(j.value,'$.qty')='integer' AND (j.value->>'$.qty')>0 THEN j.value->>'$.qty' END AS qty
    FROM endpoints ep JOIN auction_events e ON e.id=ep.bidId AND e.type='bid'
    JOIN json_each(CASE WHEN json_valid(e.detail) THEN e.detail END,'$.items') j ON j.type='object'
  ), prices AS (
    SELECT auctionId,vendorId,code AS itemCode,
      coalesce(max(name) FILTER (WHERE side='last'),max(name)) AS itemName,
      CASE WHEN count(*) FILTER (WHERE side='first')=1 THEN max(price) FILTER (WHERE side='first') END AS initialPrice,
      CASE WHEN count(*) FILTER (WHERE side='last')=1 THEN max(price) FILTER (WHERE side='last') END AS finalPrice,
      CASE WHEN count(*) FILTER (WHERE side='last')=1 THEN max(qty) FILTER (WHERE side='last') END AS quantity,
      min(uom)=max(uom) AS comparableUnits
    FROM lines WHERE code IS NOT NULL OR name IS NOT NULL
    GROUP BY auctionId,vendorId,code,CASE WHEN code IS NULL THEN lower(name) END
  ), report AS (
    SELECT s.*,p.itemCode,p.itemName,p.initialPrice,p.finalPrice,p.quantity,
      CASE WHEN p.comparableUnits THEN p.initialPrice-p.finalPrice END AS unitSaving
    FROM submissions s LEFT JOIN prices p ON p.auctionId=s.auctionId AND p.vendorId=s.vendorId
  ), amounts AS (
    SELECT report.*,100.0*unitSaving/nullif(initialPrice,0) AS percentSaving,unitSaving*quantity AS totalSaving
    FROM report
  ), matched AS (
    SELECT * FROM amounts WHERE ${vendorFilter} AND ${itemFilter} AND ${searchFilter}
  )`;
  if (!filters.grouped) {
    const rowsQuery = `SELECT ${rowFields} FROM matched m ORDER BY ${order} LIMIT ${limitParam} OFFSET ${offsetParam}`;
    const {results} = await db.prepare(sql + rowsQuery).bind(...bindings, limit + 1, offset).all();
    return {rows: results.slice(0, limit), hasMore: results.length > limit};
  }
  // Page by RFQ before expanding its rows. Include one extra ID to detect a
  // next page, but never transfer that RFQ's lines with the current page.
  const groupedQuery = `, candidates AS (
    SELECT DISTINCT auctionId,createdAt FROM matched ORDER BY createdAt DESC,auctionId
    LIMIT (${limitParam}+1) OFFSET ${offsetParam}
  ), page AS (
    SELECT auctionId FROM candidates ORDER BY createdAt DESC,auctionId LIMIT ${limitParam}
  ), summaries AS (
    SELECT a.auctionId,a.vendor AS winnerVendor,
      CASE WHEN count(a.totalSaving)=count(*) THEN total(a.totalSaving) END AS winnerTotal,
      total(a.initialPrice*a.quantity) AS baseline
    FROM page JOIN amounts a ON a.auctionId=page.auctionId AND a.position=1
    GROUP BY a.auctionId,a.vendorId
  )
  SELECT ${rowFields},m.auctionId,s.winnerVendor,s.winnerTotal,
    100.0*s.winnerTotal/nullif(s.baseline,0) AS winnerPercent,
    (SELECT count(*) FROM candidates)>${limitParam} AS hasMore
  FROM summaries s JOIN matched m ON m.auctionId=s.auctionId ORDER BY ${order}`;
  const {results} = await db.prepare(sql + groupedQuery).bind(...bindings, limit, offset).all();
  const groups = new Map();
  for (const {auctionId,winnerVendor,winnerTotal,winnerPercent,hasMore,...row} of results) {
    if (!groups.has(auctionId)) {
      groups.set(auctionId, {creator:row.creator, reference:row.reference, title:row.title,
        winnerVendor, totalSaving:winnerTotal, percentSaving:winnerPercent, rows:[]});
    }
    groups.get(auctionId).rows.push(row);
  }
  return {groups:[...groups.values()], hasMore:Boolean(results[0]?.hasMore)};
}
