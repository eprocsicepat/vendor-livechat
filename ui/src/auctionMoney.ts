import { bidTotals } from '../../worker/auction-tax.mjs';
export { bidTotals };

export function lowestBidTotal(bids: ReadonlyArray<{ exclNumeric: number; taxMode?: "ppn" | "non_ppn" }>): number | null {
  let lowest: number | null = null;
  for (const bid of bids) {
    const { total } = bidTotals(bid.exclNumeric, bid.taxMode);
    if (lowest === null || total < lowest) lowest = total;
  }
  return lowest;
}

const digits = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function formatAuctionMoney(amount: number, currency: string): string {
  return (currency === 'IDR' ? 'Rp' : currency) + ' ' + digits.format(amount);
}

// Integer amounts only. Accept Indonesian grouping and a zero decimal fraction
// from copied spreadsheet values. Never remove punctuation from an invalid value.
export function parseBidPrice(input: string, maximum = Number.MAX_SAFE_INTEGER): number | null {
  const raw = input.trim();
  let integer: string;
  if (/^\d{1,3}(?:\.\d{3})+(?:,0+)?$/.test(raw)) {
    integer = raw.split(',')[0].replaceAll('.', '');
  } else if (/^\d+(?:[.,]0{1,2})?$/.test(raw)) {
    integer = raw.split(/[.,]/)[0];
  } else {
    return null;
  }
  const value = Number(integer);
  return Number.isSafeInteger(value) && value <= maximum ? value : null;
}
