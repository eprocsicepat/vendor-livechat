import { rankedAuctionBids, countedBid } from './dashboard-query.mjs';

const dayMs = 86_400_000;
function startOfWibDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const utc = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(utc) || !new Date(utc).toISOString().startsWith(value + 'T')) return NaN;
  return utc - 7 * 3_600_000;
}

export function savingPeriod(from, to) {
  const start = from === null ? null : startOfWibDay(from);
  const lastDay = to === null ? null : startOfWibDay(to);
  if (Number.isNaN(start) || Number.isNaN(lastDay) || (start !== null && lastDay !== null && lastDay < start)) return null;
  return {start, end: lastDay === null ? null : lastDay + dayMs};
}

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
  const roomFilters = [creatorFilter, rfqFilter];
  if (filters.creatorIds?.length) {
    const ids = '?' + bindings.push(JSON.stringify(filters.creatorIds));
    roomFilters.push(`r.created_by IN (SELECT value FROM json_each(${ids}))`);
  }
  if (filters.start != null) roomFilters.push('r.created_at>=?' + bindings.push(filters.start));
  if (filters.end != null) roomFilters.push('r.created_at<?' + bindings.push(filters.end));
  // Room-wide filters can narrow the ranking input. Vendor and item filters
  // must only be applied after all competing vendors have been ranked.
  const needsRanking = filters.rank1 || filters.grouped;
  const limitParam = '?' + (bindings.length + 1), offsetParam = '?' + (bindings.length + 2);
  const rowFields = 'm.creator,m.reference,m.title,m.vendor,m.itemCode,m.itemName,m.initialPrice,m.finalPrice,m.quantity,m.unitSaving,m.percentSaving,m.totalSaving';
  const order = 'm.createdAt DESC,m.auctionId,m.vendor,m.vendorId,m.itemCode,m.itemName';
  // Resolve same-name accounts across the whole report so labels stay stable
  // when the user selects a creator, searches, or moves to another page.
  const creatorDirectory = filters.grouped ? `eligibleCreators AS (
    SELECT DISTINCT r.created_by AS id FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
    WHERE a.currency='IDR' AND EXISTS (SELECT 1 FROM auction_bids b WHERE b.auction_id=a.id AND ${countedBid})
  ), creatorOptions AS (
    SELECT c.id,trim(c.name) || CASE WHEN count(*) OVER (PARTITION BY lower(trim(c.name))) > 1
      THEN ' (@' || c.username || ')' ELSE '' END AS name
    FROM eligibleCreators e JOIN users c ON c.id=e.id
  ),` : '';
  const sql = `WITH ${creatorDirectory} accessible AS (
    SELECT a.id,r.created_at AS createdAt,c.id AS creatorId,c.name AS creator,r.reference,r.title
    FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
    JOIN ${filters.grouped ? 'creatorOptions' : 'users'} c ON c.id=r.created_by
    WHERE a.currency='IDR' AND ${roomFilters.join(' AND ')}
  ), ${needsRanking ? rankedAuctionBids + ',' : ''} submissions AS (
    SELECT a.id AS auctionId,b.vendor_id AS vendorId,a.createdAt,a.creatorId,a.creator,a.reference,a.title,v.name AS vendor,
      ${needsRanking ? 'b.position' : 'NULL'} AS position
    FROM accessible a JOIN ${needsRanking ? 'ranked' : 'auction_bids'} b ON b.auction_id=a.id
    JOIN users v ON v.id=b.vendor_id
    WHERE ${filters.rank1 ? 'b.position=1' : needsRanking ? '1' : countedBid}
    GROUP BY a.id,b.vendor_id
  ), endpoints AS (
    SELECT s.auctionId,s.vendorId,'first' AS side,(SELECT b.id FROM auction_bids b
      WHERE b.auction_id=s.auctionId AND b.vendor_id=s.vendorId AND ${countedBid} ORDER BY b.created_at,b.rowid LIMIT 1) AS bidId
    FROM submissions s
    UNION ALL
    SELECT s.auctionId,s.vendorId,'last',(SELECT b.id FROM auction_bids b
      WHERE b.auction_id=s.auctionId AND b.vendor_id=s.vendorId AND ${countedBid} ORDER BY b.created_at DESC,b.rowid DESC LIMIT 1)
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
  // The workbook reads every matching RFQ in the same snapshot as its summary.
  // The screen pages by RFQ before expanding its item rows.
  const paginated = limit !== null;
  const pagination = paginated ? `, candidates AS (
    SELECT auctionId,createdAt FROM matchingRooms ORDER BY createdAt DESC,auctionId
    LIMIT (${limitParam}+1) OFFSET ${offsetParam}
  ), page AS (
    SELECT auctionId FROM candidates ORDER BY createdAt DESC,auctionId LIMIT ${limitParam}
  )` : '';
  const groupedQuery = `, matchingRooms AS (
    SELECT DISTINCT auctionId,createdAt FROM matched
  )${pagination}, summaries AS (
    SELECT a.auctionId,a.creatorId,a.creator,a.vendor AS winnerVendor,
      CASE WHEN count(a.totalSaving)=count(*) THEN total(a.totalSaving) END AS winnerTotal,
      total(a.initialPrice*a.quantity) AS baseline
    FROM matchingRooms f JOIN amounts a ON a.auctionId=f.auctionId AND a.position=1
    GROUP BY a.auctionId,a.vendorId
  ), creatorSummary AS (
    SELECT creatorId,creator,count(*) AS totalRfq,
      count(*)-count(winnerTotal) AS missingRfq,sum(winnerTotal) AS totalSaving
    FROM summaries GROUP BY creatorId,creator
  ), pageRows AS (
    SELECT ${rowFields},m.auctionId,s.winnerVendor,s.winnerTotal,
      100.0*s.winnerTotal/nullif(s.baseline,0) AS winnerPercent
    FROM summaries s JOIN matched m ON m.auctionId=s.auctionId
    ${paginated ? 'JOIN page ON page.auctionId=m.auctionId' : ''} ORDER BY ${order}
  )
  SELECT 'meta' AS kind,json_object('hasMore',${paginated ? `(SELECT count(*) FROM candidates)>${limitParam}` : '0'},
    'summary',json((SELECT json_group_array(json_object('creatorId',creatorId,'creator',creator,'totalRfq',totalRfq,'missingRfq',missingRfq,'totalSaving',totalSaving)
      ORDER BY totalSaving DESC,creator COLLATE NOCASE,creatorId) FROM creatorSummary)),
    'creatorOptions',json((SELECT json_group_array(json_object('id',id,'name',name) ORDER BY name COLLATE NOCASE,id) FROM creatorOptions))
  ) AS payload
  UNION ALL
  SELECT 'row',json_object('creator',creator,'reference',reference,'title',title,'vendor',vendor,
    'itemCode',itemCode,'itemName',itemName,'initialPrice',initialPrice,'finalPrice',finalPrice,
    'quantity',quantity,'unitSaving',unitSaving,'percentSaving',percentSaving,'totalSaving',totalSaving,
    'auctionId',auctionId,'winnerVendor',winnerVendor,'winnerTotal',winnerTotal,'winnerPercent',winnerPercent)
  FROM pageRows`;
  if (paginated) bindings.push(limit, offset);
  const {results} = await db.prepare(sql + groupedQuery).bind(...bindings).all();
  const meta = JSON.parse(results[0].payload);
  const groups = new Map();
  for (const entry of results.slice(1)) {
    const {auctionId,winnerVendor,winnerTotal,winnerPercent,...row} = JSON.parse(entry.payload);
    if (!groups.has(auctionId)) {
      groups.set(auctionId, {creator:row.creator, reference:row.reference, title:row.title,
        winnerVendor, totalSaving:winnerTotal, percentSaving:winnerPercent, rows:[]});
    }
    groups.get(auctionId).rows.push(row);
  }
  return {groups:[...groups.values()], hasMore:Boolean(meta.hasMore), summary:meta.summary, creatorOptions:meta.creatorOptions};
}
