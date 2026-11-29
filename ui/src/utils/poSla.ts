import type {
  PurchaseOrderDeliveryBatch,
  PurchaseOrderItem,
  PurchaseOrderStatus,
} from '../types/chat';

export const MAX_PARTIAL_GAP_DAYS = 7;

const EXCLUDED_PO_STATUSES = new Set<PurchaseOrderStatus>(['Draft', 'Cancelled']);

export function toLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoToDisplayDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseDisplayDateToIso(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const slashMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (slashMatch) {
    return `${slashMatch[3]}-${slashMatch[2]}-${slashMatch[1]}`;
  }
  return '';
}

export function diffCalendarDays(laterIso: string, earlierIso: string): number {
  const p1 = laterIso.split('-').map(Number);
  const p2 = earlierIso.split('-').map(Number);
  if (p1.length !== 3 || p2.length !== 3) return 0;
  const ms1 = Date.UTC(p1[0], p1[1] - 1, p1[2]);
  const ms2 = Date.UTC(p2[0], p2[1] - 1, p2[2]);
  return Math.round((ms1 - ms2) / 86_400_000);
}

export function getPoExpectedDeliveryIso(po: PurchaseOrderItem): string {
  if (po.expectedDeliveryIso && /^\d{4}-\d{2}-\d{2}$/.test(po.expectedDeliveryIso)) {
    return po.expectedDeliveryIso;
  }
  return parseDisplayDateToIso(po.expectedDelivery);
}

export function getSortedPoBatches(po: PurchaseOrderItem): PurchaseOrderDeliveryBatch[] {
  const raw = po.deliveryBatches ?? [];
  return [...raw]
    .sort((a, b) => {
      const cmp = a.deliveryDateIso.localeCompare(b.deliveryDateIso);
      return cmp !== 0 ? cmp : a.batchNo - b.batchNo;
    })
    .map((b, idx) => ({
      ...b,
      batchNo: idx + 1,
    }));
}

export type PoSlaVerdict =
  | 'on_time'
  | 'partial_on_track'
  | 'breach_late'
  | 'breach_gap'
  | 'breach_overdue'
  | 'pending'
  | 'excluded';

export interface PoSlaEvaluation {
  isValidPo: boolean;
  inSlaScope: boolean;
  hasDeliveryStarted: boolean;
  isPartial: boolean;
  isDeliveredComplete: boolean;
  deliveredQty: number;
  completionPercent: number;
  expectedDeliveryIso: string;
  actualDeliveryIso: string | null;
  maxBatchGapDays: number | null;
  gapViolationsCount: number;
  dayVariance: number | null;
  verdict: PoSlaVerdict;
  isSlaCompliant: boolean;
  label: string;
  reason: string;
}

export function evaluatePoSla(
  po: PurchaseOrderItem,
  referenceIso: string = toLocalIsoDate()
): PoSlaEvaluation {
  const expectedIso = getPoExpectedDeliveryIso(po);

  if (EXCLUDED_PO_STATUSES.has(po.status)) {
    return {
      isValidPo: false,
      inSlaScope: false,
      hasDeliveryStarted: false,
      isPartial: false,
      isDeliveredComplete: false,
      deliveredQty: 0,
      completionPercent: 0,
      expectedDeliveryIso: expectedIso,
      actualDeliveryIso: null,
      maxBatchGapDays: null,
      gapViolationsCount: 0,
      dayVariance: null,
      verdict: 'excluded',
      isSlaCompliant: false,
      label: po.status,
      reason: 'PO Draft/Cancelled tidak dihitung dalam evaluasi SLA.',
    };
  }

  const batches = getSortedPoBatches(po);
  const explicitActualIso =
    po.actualDeliveryIso || parseDisplayDateToIso(po.actualDelivery) || '';

  let deliveredQty = 0;
  let actualIso: string | null = null;
  let maxBatchGapDays: number | null = null;
  let gapViolationsCount = 0;

  if (batches.length > 0) {
    deliveredQty = batches.reduce((sum, b) => sum + Math.max(0, b.qty), 0);
    actualIso = batches[batches.length - 1].deliveryDateIso;
    for (let i = 1; i < batches.length; i++) {
      const gap = Math.max(
        0,
        diffCalendarDays(batches[i].deliveryDateIso, batches[i - 1].deliveryDateIso)
      );
      maxBatchGapDays = maxBatchGapDays === null ? gap : Math.max(maxBatchGapDays, gap);
      if (gap > MAX_PARTIAL_GAP_DAYS) {
        gapViolationsCount += 1;
      }
    }
  } else if (explicitActualIso || po.status === 'Completed') {
    deliveredQty = po.qtyNum;
    actualIso = explicitActualIso || expectedIso || null;
  }

  const hasDeliveryStarted =
    batches.length > 0 ||
    Boolean(actualIso) ||
    po.status === 'Completed' ||
    po.status === 'Partial Delivery';

  const isDeliveredComplete =
    po.qtyNum > 0
      ? deliveredQty >= po.qtyNum || (batches.length === 0 && po.status === 'Completed')
      : po.status === 'Completed';

  const isPartial =
    batches.length > 1 ||
    po.status === 'Partial Delivery' ||
    (hasDeliveryStarted && !isDeliveredComplete);

  const completionPercent =
    po.qtyNum > 0
      ? Math.min(100, Math.round((deliveredQty / po.qtyNum) * 100))
      : isDeliveredComplete
      ? 100
      : 0;

  // Case 1: No delivery recorded yet
  if (!hasDeliveryStarted) {
    const overdueDays = expectedIso ? diffCalendarDays(referenceIso, expectedIso) : 0;
    if (expectedIso && overdueDays > 0) {
      return {
        isValidPo: true,
        inSlaScope: true,
        hasDeliveryStarted: false,
        isPartial: false,
        isDeliveredComplete: false,
        deliveredQty: 0,
        completionPercent: 0,
        expectedDeliveryIso: expectedIso,
        actualDeliveryIso: null,
        maxBatchGapDays: null,
        gapViolationsCount: 0,
        dayVariance: overdueDays,
        verdict: 'breach_overdue',
        isSlaCompliant: false,
        label: 'Overdue',
        reason: `Lewat estimasi kirim ${overdueDays} hari dan belum ada pengiriman.`,
      };
    }
    return {
      isValidPo: true,
      inSlaScope: false,
      hasDeliveryStarted: false,
      isPartial: false,
      isDeliveredComplete: false,
      deliveredQty: 0,
      completionPercent: 0,
      expectedDeliveryIso: expectedIso,
      actualDeliveryIso: null,
      maxBatchGapDays: null,
      gapViolationsCount: 0,
      dayVariance: null,
      verdict: 'pending',
      isSlaCompliant: false,
      label: 'Belum Jatuh Tempo',
      reason: 'Belum ada batch kirim dan masih dalam batas estimasi.',
    };
  }

  // Case 2: Delivery exists (full or partial)
  const dayVariance =
    actualIso && expectedIso ? diffCalendarDays(actualIso, expectedIso) : null;
  const exceedsExpected = dayVariance !== null && dayVariance > 0;
  const exceedsGap = gapViolationsCount > 0;

  if (isDeliveredComplete) {
    if (exceedsGap) {
      return {
        isValidPo: true,
        inSlaScope: true,
        hasDeliveryStarted: true,
        isPartial,
        isDeliveredComplete: true,
        deliveredQty,
        completionPercent: 100,
        expectedDeliveryIso: expectedIso,
        actualDeliveryIso: actualIso,
        maxBatchGapDays,
        gapViolationsCount,
        dayVariance,
        verdict: 'breach_gap',
        isSlaCompliant: false,
        label: 'Breach Jeda > 7 Hari',
        reason: `Jeda antar batch mencapai ${maxBatchGapDays} hari (maks. ${MAX_PARTIAL_GAP_DAYS} hari kalender).`,
      };
    }

    if (exceedsExpected) {
      return {
        isValidPo: true,
        inSlaScope: true,
        hasDeliveryStarted: true,
        isPartial,
        isDeliveredComplete: true,
        deliveredQty,
        completionPercent: 100,
        expectedDeliveryIso: expectedIso,
        actualDeliveryIso: actualIso,
        maxBatchGapDays,
        gapViolationsCount,
        dayVariance,
        verdict: 'breach_late',
        isSlaCompliant: false,
        label: 'Terlambat',
        reason: `Tiba ${dayVariance} hari melewati estimasi pengiriman.`,
      };
    }

    const earlyText =
      dayVariance === null
        ? 'Sesuai estimasi'
        : dayVariance === 0
        ? 'Tepat pada tanggal estimasi'
        : `${Math.abs(dayVariance)} hari lebih cepat dari estimasi`;

    return {
      isValidPo: true,
      inSlaScope: true,
      hasDeliveryStarted: true,
      isPartial,
      isDeliveredComplete: true,
      deliveredQty,
      completionPercent: 100,
      expectedDeliveryIso: expectedIso,
      actualDeliveryIso: actualIso,
      maxBatchGapDays,
      gapViolationsCount,
      dayVariance,
      verdict: 'on_time',
      isSlaCompliant: true,
      label: isPartial ? 'On Time (Parsial)' : 'Tepat Waktu',
      reason: isPartial
        ? `${earlyText} · ${batches.length} batch (jeda maks ${maxBatchGapDays ?? 0} hari)`
        : earlyText,
    };
  }

  // Case 3: Partial delivery still in progress (0 < deliveredQty < qtyNum)
  const daysSinceLastBatch = actualIso ? Math.max(0, diffCalendarDays(referenceIso, actualIso)) : 0;
  const overdueRemaining = expectedIso ? diffCalendarDays(referenceIso, expectedIso) > 0 : false;

  if (exceedsGap || daysSinceLastBatch > MAX_PARTIAL_GAP_DAYS) {
    const gapShown = Math.max(maxBatchGapDays ?? 0, daysSinceLastBatch);
    return {
      isValidPo: true,
      inSlaScope: true,
      hasDeliveryStarted: true,
      isPartial: true,
      isDeliveredComplete: false,
      deliveredQty,
      completionPercent,
      expectedDeliveryIso: expectedIso,
      actualDeliveryIso: actualIso,
      maxBatchGapDays: gapShown,
      gapViolationsCount: Math.max(1, gapViolationsCount),
      dayVariance,
      verdict: 'breach_gap',
      isSlaCompliant: false,
      label: 'Breach Jeda > 7 Hari',
      reason: `Jarak kirim parsial ${gapShown} hari melebihi batas ${MAX_PARTIAL_GAP_DAYS} hari kalender.`,
    };
  }

  if (exceedsExpected || overdueRemaining) {
    const lateDays = expectedIso ? Math.max(1, diffCalendarDays(referenceIso, expectedIso)) : 1;
    return {
      isValidPo: true,
      inSlaScope: true,
      hasDeliveryStarted: true,
      isPartial: true,
      isDeliveredComplete: false,
      deliveredQty,
      completionPercent,
      expectedDeliveryIso: expectedIso,
      actualDeliveryIso: actualIso,
      maxBatchGapDays,
      gapViolationsCount,
      dayVariance: lateDays,
      verdict: 'breach_late',
      isSlaCompliant: false,
      label: 'Terlambat (Parsial)',
      reason: `Sisa pengiriman belum tuntas & sudah melewati estimasi (${lateDays} hari).`,
    };
  }

  return {
    isValidPo: true,
    inSlaScope: true,
    hasDeliveryStarted: true,
    isPartial: true,
    isDeliveredComplete: false,
    deliveredQty,
    completionPercent,
    expectedDeliveryIso: expectedIso,
    actualDeliveryIso: actualIso,
    maxBatchGapDays,
    gapViolationsCount,
    dayVariance,
    verdict: 'partial_on_track',
    isSlaCompliant: true,
    label: 'Parsial · Dalam SLA',
    reason: `Terkirim ${completionPercent}% (${batches.length} batch) · jeda ≤ ${MAX_PARTIAL_GAP_DAYS} hari & belum lewat estimasi.`,
  };
}

export interface PoSlaSummary {
  totalValidPos: number;
  deliveredPosCount: number;
  evaluatedPosCount: number;
  compliantPosCount: number;
  breachPosCount: number;
  onTimeCount: number;
  partialOnTrackCount: number;
  overdueCount: number;
  pendingCount: number;
  slaPercent: number | null;
  deliveredRatioPercent: number | null;
  avgVarianceDays: number | null;
}

export function summarizePoSlaMetrics(
  validOrders: PurchaseOrderItem[],
  referenceIso: string = toLocalIsoDate()
): PoSlaSummary {
  let deliveredPosCount = 0;
  let evaluatedPosCount = 0;
  let compliantPosCount = 0;
  let breachPosCount = 0;
  let onTimeCount = 0;
  let partialOnTrackCount = 0;
  let overdueCount = 0;
  let pendingCount = 0;

  let varianceSum = 0;
  let varianceCount = 0;

  for (const po of validOrders) {
    const evalRes = evaluatePoSla(po, referenceIso);
    if (!evalRes.isValidPo) continue;

    if (evalRes.hasDeliveryStarted) {
      deliveredPosCount += 1;
    }

    if (evalRes.inSlaScope) {
      evaluatedPosCount += 1;
      if (evalRes.isSlaCompliant) {
        compliantPosCount += 1;
      } else {
        breachPosCount += 1;
      }
      if (evalRes.verdict === 'on_time') onTimeCount += 1;
      if (evalRes.verdict === 'partial_on_track') partialOnTrackCount += 1;
      if (evalRes.verdict === 'breach_overdue') overdueCount += 1;

      if (evalRes.dayVariance !== null) {
        varianceSum += evalRes.dayVariance;
        varianceCount += 1;
      }
    } else if (evalRes.verdict === 'pending') {
      pendingCount += 1;
    }
  }

  return {
    totalValidPos: validOrders.length,
    deliveredPosCount,
    evaluatedPosCount,
    compliantPosCount,
    breachPosCount,
    onTimeCount,
    partialOnTrackCount,
    overdueCount,
    pendingCount,
    slaPercent:
      evaluatedPosCount > 0 ? Math.round((compliantPosCount / evaluatedPosCount) * 100) : null,
    deliveredRatioPercent:
      validOrders.length > 0 ? Math.round((deliveredPosCount / validOrders.length) * 100) : null,
    avgVarianceDays:
      varianceCount > 0 ? Math.round((varianceSum / varianceCount) * 10) / 10 : null,
  };
}

export function getPendingDisputesCount(po: PurchaseOrderItem): number {
  return (po.deliveryDisputes ?? []).filter((d) => d.status === 'Menunggu Review').length;
}

export function hasPendingDispute(po: PurchaseOrderItem): boolean {
  return getPendingDisputesCount(po) > 0;
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function createSampleProofPdfDataUrl(lines: string[]): string {
  const contentLines = [
    'BT',
    '/F1 13 Tf',
    '50 760 Td',
    `(${escapePdfText(lines[0] ?? 'Bukti Pengiriman Resmi (POD / Surat Jalan)')}) Tj`,
    '/F1 10 Tf',
    ...lines.slice(1).flatMap((line) => ['0 -22 Td', `(${escapePdfText(line)}) Tj`]),
    'ET',
  ].join('\n');

  const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const obj2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const obj3 =
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n';
  const obj4 = `4 0 obj\n<< /Length ${contentLines.length} >>\nstream\n${contentLines}\nendstream\nendobj\n`;
  const obj5 =
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';

  const header = '%PDF-1.4\n';
  const objects = [obj1, obj2, obj3, obj4, obj5];
  const offsets: number[] = [];
  let cursor = header.length;
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefStart = cursor;
  const xrefRows = [
    '0000000000 65535 f ',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ].join('\n');

  const pdf =
    header +
    objects.join('') +
    `xref\n0 ${objects.length + 1}\n${xrefRows}\n` +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefStart}\n%%EOF`;

  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(pdf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `data:application/pdf;base64,${btoa(binary)}`;
  }
  return '';
}

