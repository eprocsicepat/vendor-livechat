function bidRanking(source, ranking, periodOnly) {
  return `${source} AS (
    SELECT b.id AS bid_id,b.auction_id,b.vendor_id,b.amount,b.created_at,b.rowid AS seq,
      COUNT(*) OVER by_vendor AS bid_count,
      MAX(b.created_at) OVER by_vendor AS latest_bid,
      ROW_NUMBER() OVER (PARTITION BY b.auction_id,b.vendor_id ORDER BY b.amount,b.created_at,b.rowid) AS best
    FROM accessible a JOIN auction_bids b ON b.auction_id=a.id
    ${periodOnly ? 'WHERE b.created_at >= ?1 AND b.created_at < ?2' : ''}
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
  return `WITH accessible AS (
    SELECT a.id,a.status,a.currency,a.deadline,a.rfq_version,a.created_by,a.rfq_id,a.created_at
    FROM visible_auctions a
    ${staff ? '' : "WHERE a.status <> 'draft' AND EXISTS (SELECT 1 FROM auction_current_assignments v WHERE v.auction_id=a.id AND v.vendor_id=?4)"}
  ), ${rankedAuctionBids}
  ${filtered ? ', ' + bidRanking('period_bids','period_ranked',true) : ''}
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
  LEFT JOIN auction_reports rep ON rep.auction_id=a.id
  LEFT JOIN auction_report_results result ON result.auction_id=a.id AND result.vendor_id=b.vendor_id
  ${staff ? '' : 'WHERE b.vendor_id=?4'}
  ORDER BY a.created_at DESC,a.id,rank`;
}
