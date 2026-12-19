import type {
  AccountBalances,
  AttackSimulationResult,
  MarketSnapshot,
  RiskBriefResponse,
} from '../../shared/types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchMarketState(): Promise<MarketSnapshot> {
  return jsonFetch<MarketSnapshot>('/api/market/state');
}

export function fetchAccount(address: string): Promise<AccountBalances> {
  return jsonFetch<AccountBalances>(`/api/account/${encodeURIComponent(address)}`);
}

export function prepareTx(payload: Record<string, unknown>): Promise<{
  xdr: string;
  networkPassphrase: string;
  summary: string;
}> {
  return jsonFetch('/api/tx/prepare', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function submitTx(signedXdr: string): Promise<{
  txHash: string;
  ledger: number;
  explorerUrl: string;
}> {
  return jsonFetch('/api/tx/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ signedXdr }),
  });
}

export function simulateAttack(
  scenario: 'spread_poison' | 'stale_feed' | 'ltv_breach',
): Promise<AttackSimulationResult> {
  return jsonFetch<AttackSimulationResult>('/api/attack/simulate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
}

export function fetchRiskBrief(): Promise<RiskBriefResponse> {
  return jsonFetch<RiskBriefResponse>('/api/ai/risk-brief', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
}
