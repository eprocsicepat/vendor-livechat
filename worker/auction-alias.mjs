const ALIAS_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const ALIAS_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ALIAS_DIGITS = '23456789';

export function getVendorAliasForAuction(auctionId, vendorKey) {
  const seed = `${auctionId}::${vendorKey}`;
  let h1 = 2166136261;
  let h2 = 1315423911;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = ((h2 << 5) + ch + (h2 >>> 2)) >>> 0;
  }
  const c1 = (h1 & 1) === 0 ? ALIAS_LOWER[h1 % ALIAS_LOWER.length] : ALIAS_UPPER[h1 % ALIAS_UPPER.length];
  const c2 = ALIAS_DIGITS[(h1 >>> 5) % ALIAS_DIGITS.length];
  const c3 = ALIAS_UPPER[(h2 >>> 3) % ALIAS_UPPER.length];
  const c4 = ((h2 >>> 9) & 1) === 0 ? ALIAS_DIGITS[(h2 >>> 11) % ALIAS_DIGITS.length] : ALIAS_LOWER[(h2 >>> 11) % ALIAS_LOWER.length];
  return `${c1}${c2}${c3}${c4}`;
}

