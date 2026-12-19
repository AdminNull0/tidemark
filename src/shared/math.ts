export const STROOPS_PER_TOKEN = 10_000_000;
export const SCALE_E7 = 10_000_000;
export const BPS_DENOM = 10_000;

export function aprBpsForTerm(termDays: 7 | 14 | 30): number {
  if (termDays === 7) return 580;
  if (termDays === 14) return 620;
  return 680;
}

export function previewRepoMetrics(params: {
  collateralTbill: number;
  borrowUsdc: number;
  navUsd: number;
  maxLtvBps: number;
  liqThresholdBps: number;
  termDays: 7 | 14 | 30;
  protocolFeeBps: number;
}) {
  const collateralUsd = Math.max(0, params.collateralTbill * params.navUsd);
  const maxBorrowUsdc = (collateralUsd * params.maxLtvBps) / BPS_DENOM;
  const borrow = Math.max(0, params.borrowUsdc);
  const ltvBps = collateralUsd > 0 ? Math.round((borrow * BPS_DENOM) / collateralUsd) : 0;
  const healthFactorBps =
    borrow > 0 ? Math.round((collateralUsd * params.liqThresholdBps) / borrow) : 10_000;
  const aprBps = aprBpsForTerm(params.termDays);
  const interestEstUsdc = (borrow * (aprBps / BPS_DENOM) * params.termDays) / 365;
  const feeEstUsdc = borrow * (params.protocolFeeBps / BPS_DENOM);
  const exceedsMaxLtv = borrow > maxBorrowUsdc || borrow <= 0;

  return {
    collateralUsd,
    maxBorrowUsdc,
    ltvBps,
    healthFactorBps,
    aprBps,
    interestEstUsdc,
    feeEstUsdc,
    totalRepayEstUsdc: borrow + Number((interestEstUsdc + feeEstUsdc).toFixed(4)),
    exceedsMaxLtv,
  };
}

export function toStroops(tokens: number): string {
  return Math.round(tokens * STROOPS_PER_TOKEN).toString();
}

export function fromStroops(raw: string | number | bigint): number {
  const n = typeof raw === 'bigint' ? Number(raw) : Number(raw);
  return Number.isFinite(n) ? n / STROOPS_PER_TOKEN : 0;
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}
