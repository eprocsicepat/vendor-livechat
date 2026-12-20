// Keep originals available to audit and document lookups. Apply exclusions
// before any ranking window, per-vendor counts or period filters.
export const countedBid = `NOT EXISTS (SELECT 1 FROM auction_events exclusion
  WHERE exclusion.id='excluded-bid:'||b.id AND exclusion.type='bid_excluded')`;

function bidRanking(source, ranking, periodOnly, staff = true) {
  return `${source} AS (
    SELECT b.id AS bid_id,b.auction_id,b.vendor_id,b.amount,b.created_at,b.rowid AS seq,
      COUNT(*) OVER by_vendor AS bid_count,
      MAX(b.created_at) OVER by_vendor AS latest_bid,
      ROW_NUMBER() OVER (PARTITION BY b.auction_id,b.vendor_id ORDER BY b.amount,b.created_at,b.rowid) AS best
    FROM accessible a ${staff ? 'JOIN' : 'CROSS JOIN'} auction_bids b ON b.auction_id=a.id
    WHERE ${countedBid} ${periodOnly ? 'AND b.created_at >= ?1 AND b.created_at < ?2' : ''}
    WINDOW by_vendor AS (PARTITION BY b.auction_id,b.vendor_id)
  ), ${ranking} AS (
    SELECT chosen.*,ROW_NUMBER() OVER (PARTITION BY chosen.auction_id ORDER BY
      chosen.amount * CASE WHEN json_extract(CASE WHEN json_valid(e.detail) THEN e.detail END,'$.taxMode')='non_ppn' THEN 100 ELSE 111 END,
      chosen.created_at,chosen.seq) AS position
    FROM ${source} chosen LEFT JOIN auction_events e ON e.id=chosen.bid_id WHERE chosen.best=1
  )`;
}

// Compare current offers in hundredths of a currency unit before restricting vendor visibility.
export const rankedAuctionBids = bidRanking('all_bids','ranked',false);

export function dashboardActivityQuery(staff, filtered) {
  const period = filtered ? 'period' : 'b';
  // Rank all competing bids in the RFQs the vendor can see and has bid on.
  // Check lifetime participation here so period filters retain the historical result.
  const state = staff ? 'a.status' : "CASE WHEN x.auction_id IS NOT NULL AND invited.vendor_id NOT IN (SELECT value FROM json_each(x.vendor_ids)) THEN 'closed' ELSE a.status END";
  const rooms = staff ? 'FROM visible_auctions a' : `FROM auction_current_assignments invited
    JOIN visible_auctions a ON a.id=invited.auction_id LEFT JOIN auction_extensions x ON x.auction_id=a.id
    WHERE invited.vendor_id=?4 AND a.status<>'draft' AND EXISTS (
      SELECT 1 FROM auction_bids own WHERE own.auction_id=a.id AND own.vendor_id=?4)`;
  return `WITH accessible AS (
    SELECT a.id,${state} AS status,a.currency,a.deadline,a.rfq_version,a.created_by,a.rfq_id,a.created_at
    ${rooms}
  ), ${bidRanking('all_bids','ranked',false,staff)}
  ${filtered ? ', ' + bidRanking('period_bids','period_ranked',true,staff) : ''}
  SELECT a.id,r.reference,r.title,a.rfq_version,a.currency,
    CASE WHEN a.status='live' AND a.deadline <= ?3 THEN 'closed' ELSE a.status END AS status,
    p.id AS pic_id,p.name AS pic_name,v.id AS vendor_id,v.name AS vendor_name,
    COALESCE(${period}.bid_count,0) AS period_count,${period}.latest_bid AS last_in_period,
    ${period}.amount AS period_amount,${period}.position AS period_rank,
    COALESCE(result.amount,b.amount) AS amount,b.position AS rank,
    CASE WHEN a.status='closed' OR (a.status='live' AND a.deadline <= ?3) THEN COALESCE(rep.closed_at,a.deadline) END AS closed_at
  FROM ranked b JOIN accessible a ON a.id=b.auction_id JOIN auction_rfqs r ON r.id=a.rfq_id
  JOIN users p ON p.id=a.created_by JOIN users v ON v.id=b.vendor_id
  ${filtered ? 'LEFT JOIN period_ranked period ON period.auction_id=b.auction_id AND period.vendor_id=b.vendor_id' : ''}
  LEFT JOIN auction_reports rep ON rep.auction_id=a.id AND a.status=\'closed\'
  LEFT JOIN auction_report_results result ON result.auction_id=rep.auction_id AND result.vendor_id=b.vendor_id
  ${staff ? '' : 'WHERE b.vendor_id=?4'}
  ORDER BY a.created_at DESC,a.id,rank`;
}

// The database epoch isolates deployments/database copies initialized separately.
// Validate the transactional revision on every call, after staff authentication.
const staffRankings = new Map();
const maxStaffEntries = 4;
const maxStaffCharacters = 256 * 1024;

const staffRevisionQuery = `SELECT l.epoch, l.revision AS list_revision, r.revision AS ranking_revision,
    (SELECT MIN(deadline) FROM auctions WHERE status='live' AND deadline>?1) AS next_deadline
  FROM auction_list_revision l JOIN auction_dashboard_revision r ON r.id=1 WHERE l.id=1`;

export async function readStaffDashboardActivity(db, start, end, filtered, timestamp) {
  // Read the marker before the data. A concurrent writer advances the marker
  // in the same transaction, so its previous result can never satisfy the next check.
  const marker = await db.prepare(staffRevisionQuery).bind(timestamp).first();
  const key = JSON.stringify([marker.epoch, marker.list_revision, marker.ranking_revision, start, end, filtered]);
  const cached = staffRankings.get(key);
  if (cached && timestamp >= cached.from && timestamp < cached.until) {
    staffRankings.delete(key);
    staffRankings.set(key, cached);
    return cached.results;
  }
  const {results} = await db.prepare(dashboardActivityQuery(true, filtered)).bind(start, end, timestamp).all();
  if (results.length <= 2048 && JSON.stringify(results).length <= maxStaffCharacters) {
    staffRankings.set(key, {results, from:timestamp, until:Math.min(marker.next_deadline ?? Infinity, timestamp + 300_000)});
    if (staffRankings.size > maxStaffEntries) staffRankings.delete(staffRankings.keys().next().value);
  }
  return results;
}
