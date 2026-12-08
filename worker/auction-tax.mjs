export function bidTotals(subtotal, taxMode = "ppn") {
  const tax = taxMode === "non_ppn" ? 0 : Math.round(subtotal * 11) / 100;
  return { tax, total: Math.round((subtotal + tax) * 100) / 100 };
}
