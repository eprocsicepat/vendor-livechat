export type Entry = {
  id: string; reference: string; title: string; status: string; currency: string; rfq_version: number;
  pic_id: string; pic_name: string; vendor_id: string; vendor_name: string;
  period_amount: number | null; period_rank: number | null; period_count: number; last_in_period: number | null; rank: number; amount: number; closed_at: number | null;
};

export function wibDay(ms: number) {return new Date(ms + 7 * 3600000).toISOString().slice(0,10);}

// Keep card totals independent from detail tabs and search input while typing.
export function summarizeActivity(rows: Entry[], staff: boolean, pic: string, vendor: string, from: string, to: string) {
  const bidRows: Entry[] = [], winners: Entry[] = [];
  const closed = new Set<string>(), packages = new Set<string>();
  const wonValues = new Map<string,number>();
  let count = 0;
  for (const row of rows) {
    if (staff && ((pic && row.pic_id !== pic) || (vendor && row.vendor_id !== vendor))) continue;
    if (row.period_count > 0) {
      bidRows.push(row);
      count += row.period_count;
      packages.add(row.id);
    }
    if (row.closed_at === null) continue;
    if (from || to) {
      const day = wibDay(row.closed_at);
      if ((from && day < from) || (to && day > to)) continue;
    }
    closed.add(row.id);
    if (row.rank === 1) {
      winners.push(row);
      wonValues.set(row.currency, (wonValues.get(row.currency) || 0) + row.amount);
    }
  }
  return {bidRows, winners, wonValues, closedCount: closed.size, count, packages: packages.size};
}

export function activityDetail(summary: ReturnType<typeof summarizeActivity>, wins: boolean) {
  const rows = wins ? summary.winners : summary.bidRows.map(r => ({
    ...r, amount: r.period_amount ?? r.amount, rank: r.period_rank ?? r.rank
  }));
  const versions = new Map<number,number>();
  let live = 0, closed = 0, rank1 = 0;
  for (const row of rows) {
    if (wins) versions.set(row.rfq_version, (versions.get(row.rfq_version) ?? 0) + 1);
    else {
      if (row.status === 'live') live++;
      if (row.status === 'closed') closed++;
      if (row.rank === 1) rank1++;
    }
  }
  const tabs: [string, string, number][] = wins
    ? [['all','Semua pemenang', rows.length], ['highest','Nilai tertinggi', rows.length],
       ...[...versions].sort(([a],[b])=>a-b).map(([v,n]): [string,string,number]=>['v'+v,'RFQ v'+v,n])]
    : [['all','Semua bid',rows.length],['live','Live',live],['closed','Ditutup',closed],['rank1','Peringkat #1',rank1]];
  return {rows, tabs};
}

export function visibleActivity(rows: Entry[], wins: boolean, tab: string) {
  const date = (r:Entry) => wins ? r.closed_at || 0 : r.last_in_period || 0;
  return rows.filter(r => tab==='all' || tab==='highest' ||
    (tab==='rank1' ? r.rank===1 : tab.startsWith('v') ? r.rfq_version===Number(tab.slice(1)) : r.status===tab)
  ).sort((a,b)=>tab==='highest' ? a.currency.localeCompare(b.currency)||b.amount-a.amount :
    date(b)-date(a) || a.id.localeCompare(b.id) || a.rank-b.rank);
}
