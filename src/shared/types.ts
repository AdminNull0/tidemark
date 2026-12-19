export interface FeedQuote {
  publisher: string;
  label: string;
  priceE7: string;
  priceUsd: number;
  updatedAt: number;
}

export interface GuardedOracleState {
  medianE7: string;
  medianUsd: number;
  minUsd: number;
  maxUsd: number;
  spreadBps: number;
  maxSpreadBps: number;
  maxAgeSecs: number;
  oldestTs: number;
  feedCount: number;
  healthy: boolean;
  statusReason: string | null;
  feeds: FeedQuote[];
}

export interface PoolStateView {
  totalSupplied: number;
  totalBorrowed: number;
  availableLiquidity: number;
  utilizationPct: number;
  totalShares: number;
  sharePrice: number;
  totalFeesEarned: number;
  activePositions: number;
  totalPositions: number;
  maxLtvBps: number;
  liqThresholdBps: number;
  liqBonusBps: number;
  protocolFeeBps: number;
}

export interface RepoPositionView {
  id: number;
  borrower: string;
  vaultMemoId: number;
  collateralTbill: number;
  collateralUsd: number;
  principalUsdc: number;
  totalDebtUsdc: number;
  aprBps: number;
  termDays: number;
  openedAt: number;
  maturityAt: number;
  currentLtvBps: number;
  healthFactorBps: number;
  isLiquidatable: boolean;
  status: 'Active' | 'Repaid' | 'Liquidated';
}

export interface ProofTxRecord {
  label: string;
  contract: string;
  method: string;
  txHash: string;
  ledger: number;
  timestamp: string;
  explorerUrl: string;
}

export interface DeploymentManifest {
  network: 'testnet';
  networkPassphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  protocolVersion: number;
  deployedAt: string;
  contracts: {
    tbillToken: string;
    tusdcToken: string;
    oracleGuard: string;
    repoMarket: string;
  };
  accounts: {
    admin: string;
    lenderDemo: string;
    borrowerDemo: string;
    publishers: Array<{ label: string; address: string }>;
  };
  proofTransactions: ProofTxRecord[];
}

export interface MarketSnapshot {
  latestLedger: number;
  protocolVersion: number;
  fetchedAt: string;
  oracle: GuardedOracleState;
  pool: PoolStateView;
  positions: RepoPositionView[];
  manifest: DeploymentManifest;
}

export interface AccountBalances {
  address: string;
  xlm: number;
  tbill: number;
  tusdc: number;
  lpShares: number;
}

export interface AttackSimulationResult {
  scenario: 'spread_poison' | 'stale_feed' | 'ltv_breach';
  rejected: boolean;
  contractErrorCode: number | null;
  contractErrorName: string;
  summary: string;
  rawError: string;
  simulatedAt: string;
  oracleSpreadPreviewBps: number;
}

export interface RiskBriefResponse {
  headline: string;
  stance: 'CLEAR' | 'CAUTION' | 'HALT';
  confidence: string;
  bullets: string[];
  recommendedAction: string;
  modelRoute: string;
  generatedAt: string;
  snapshotLedger: number;
}
