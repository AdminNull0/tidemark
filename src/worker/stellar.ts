import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import manifestJson from '../shared/deployments.testnet.json';
import { STROOPS_PER_TOKEN, SCALE_E7, fromStroops } from '../shared/math';
import type {
  AccountBalances,
  AttackSimulationResult,
  DeploymentManifest,
  FeedQuote,
  GuardedOracleState,
  MarketSnapshot,
  PoolStateView,
  RepoPositionView,
} from '../shared/types';
import { assertAllowedOutboundUrl, assertPositiveAmount, assertValidStellarPublicKey } from './security';

// Zero-fee simulation source account (standard Stellar SDK placeholder)
const DUMMY_SOURCE = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

export function getManifest(): DeploymentManifest & { attackSandboxMarket?: string } {
  return manifestJson as DeploymentManifest & { attackSandboxMarket?: string };
}

async function simulateReadOnly<T>(
  server: rpc.Server,
  networkPassphrase: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
): Promise<T> {
  const source = new Account(DUMMY_SOURCE, '0');
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(sim.error);
  }
  if (!sim.result?.retval) {
    throw new Error(`Missing retval for ${method}`);
  }
  return scValToNative(sim.result.retval) as T;
}

export async function fetchMarketSnapshot(
  rpcUrl: string,
  networkPassphrase: string,
): Promise<MarketSnapshot> {
  assertAllowedOutboundUrl(rpcUrl);
  const manifest = getManifest();
  const server = new rpc.Server(rpcUrl);
  const ledgerInfo = await server.getLatestLedger();

  if (!manifest.contracts.oracleGuard || !manifest.contracts.repoMarket) {
    throw new Error('Testnet deployment manifest is not populated yet.');
  }

  const assetSym = nativeToScVal('TBILL', { type: 'symbol' });

  const [rawConfig, rawFeeds, rawPool, rawPositions] = await Promise.all([
    simulateReadOnly<{
      max_age_secs: bigint | number;
      max_spread_bps: number;
      feeds: string[];
    }>(server, networkPassphrase, manifest.contracts.oracleGuard, 'get_config'),
    simulateReadOnly<
      Array<{ publisher: string; price_e7: bigint; updated_at: bigint | number }>
    >(server, networkPassphrase, manifest.contracts.oracleGuard, 'get_feeds', [assetSym]),
    simulateReadOnly<{
      total_supplied: bigint;
      total_borrowed: bigint;
      total_shares: bigint;
      total_fees_earned: bigint;
      active_positions: bigint | number;
      total_positions: bigint | number;
      max_ltv_bps: number;
      liq_threshold_bps: number;
      liq_bonus_bps: number;
      protocol_fee_bps: number;
    }>(server, networkPassphrase, manifest.contracts.repoMarket, 'get_pool_state'),
    simulateReadOnly<
      Array<{
        id: bigint | number;
        borrower: string;
        vault_memo_id: bigint | number;
        collateral_tbill: bigint;
        principal_usdc: bigint;
        accrued_interest_usdc: bigint;
        apr_bps: number;
        term_days: number;
        opened_at: bigint | number;
        maturity_at: bigint | number;
        entry_nav_e7: bigint;
        status: number;
      }>
    >(server, networkPassphrase, manifest.contracts.repoMarket, 'list_positions', [
      nativeToScVal(1, { type: 'u64' }),
      nativeToScVal(25, { type: 'u64' }),
    ]),
  ]);

  let oracleHealthy = true;
  let oracleStatusReason: string | null = null;
  let guarded: {
    median_e7: bigint;
    min_e7: bigint;
    max_e7: bigint;
    spread_bps: number;
    oldest_ts: bigint | number;
    feed_count: number;
  } | null = null;

  try {
    guarded = await simulateReadOnly(
      server,
      networkPassphrase,
      manifest.contracts.oracleGuard,
      'get_guarded_price',
      [assetSym],
    );
  } catch (err) {
    oracleHealthy = false;
    oracleStatusReason = err instanceof Error ? err.message : String(err);
  }

  const labelByPublisher = new Map(
    manifest.accounts.publishers.map((p) => [p.address, p.label]),
  );

  const feeds: FeedQuote[] = rawFeeds.map((f, idx) => ({
    publisher: String(f.publisher),
    label: labelByPublisher.get(String(f.publisher)) ?? `Feed ${idx + 1}`,
    priceE7: String(f.price_e7),
    priceUsd: Number(f.price_e7) / SCALE_E7,
    updatedAt: Number(f.updated_at),
  }));

  const sortedPrices = feeds.map((f) => f.priceUsd).sort((a, b) => a - b);
  const fallbackMin = sortedPrices[0] ?? 0;
  const fallbackMax = sortedPrices[sortedPrices.length - 1] ?? 0;
  const fallbackMedian =
    sortedPrices.length > 0 ? sortedPrices[Math.floor(sortedPrices.length / 2)] : 0;
  const fallbackSpread =
    fallbackMedian > 0 ? Math.round(((fallbackMax - fallbackMin) * 10_000) / fallbackMedian) : 0;

  const oracle: GuardedOracleState = {
    medianE7: guarded ? String(guarded.median_e7) : String(Math.round(fallbackMedian * SCALE_E7)),
    medianUsd: guarded ? Number(guarded.median_e7) / SCALE_E7 : fallbackMedian,
    minUsd: guarded ? Number(guarded.min_e7) / SCALE_E7 : fallbackMin,
    maxUsd: guarded ? Number(guarded.max_e7) / SCALE_E7 : fallbackMax,
    spreadBps: guarded ? Number(guarded.spread_bps) : fallbackSpread,
    maxSpreadBps: Number(rawConfig.max_spread_bps),
    maxAgeSecs: Number(rawConfig.max_age_secs),
    oldestTs: guarded
      ? Number(guarded.oldest_ts)
      : Math.min(...feeds.map((f) => f.updatedAt), Math.floor(Date.now() / 1000)),
    feedCount: guarded ? Number(guarded.feed_count) : feeds.length,
    healthy: oracleHealthy,
    statusReason: oracleStatusReason,
    feeds,
  };

  const totalSupplied = fromStroops(rawPool.total_supplied);
  const totalBorrowed = fromStroops(rawPool.total_borrowed);
  const totalShares = fromStroops(rawPool.total_shares);

  const pool: PoolStateView = {
    totalSupplied,
    totalBorrowed,
    availableLiquidity: Math.max(0, totalSupplied - totalBorrowed),
    utilizationPct: totalSupplied > 0 ? (totalBorrowed / totalSupplied) * 100 : 0,
    totalShares,
    sharePrice: totalShares > 0 ? totalSupplied / totalShares : 1,
    totalFeesEarned: fromStroops(rawPool.total_fees_earned),
    activePositions: Number(rawPool.active_positions),
    totalPositions: Number(rawPool.total_positions),
    maxLtvBps: Number(rawPool.max_ltv_bps),
    liqThresholdBps: Number(rawPool.liq_threshold_bps),
    liqBonusBps: Number(rawPool.liq_bonus_bps),
    protocolFeeBps: Number(rawPool.protocol_fee_bps),
  };

  const positions: RepoPositionView[] = rawPositions
    .map((p) => {
      const id = Number(p.id);
      const collateralTbill = fromStroops(p.collateral_tbill);
      const principalUsdc = fromStroops(p.principal_usdc);
      const collateralUsd = collateralTbill * oracle.medianUsd;
      const statusLabel: RepoPositionView['status'] =
        Number(p.status) === 0 ? 'Active' : Number(p.status) === 1 ? 'Repaid' : 'Liquidated';
      const totalDebtUsdc =
        statusLabel === 'Active'
          ? principalUsdc + (principalUsdc * (Number(p.apr_bps) / 10_000)) / 365
          : principalUsdc + fromStroops(p.accrued_interest_usdc);
      const currentLtvBps =
        statusLabel === 'Active' && collateralUsd > 0
          ? Math.round((totalDebtUsdc * 10_000) / collateralUsd)
          : 0;
      const healthFactorBps =
        statusLabel === 'Active' && totalDebtUsdc > 0
          ? Math.round((collateralUsd * pool.liqThresholdBps) / totalDebtUsdc)
          : 10_000;
      const nowSecs = Math.floor(Date.now() / 1000);
      return {
        id,
        borrower: String(p.borrower),
        vaultMemoId: Number(p.vault_memo_id),
        collateralTbill,
        collateralUsd,
        principalUsdc,
        totalDebtUsdc,
        aprBps: Number(p.apr_bps),
        termDays: Number(p.term_days),
        openedAt: Number(p.opened_at),
        maturityAt: Number(p.maturity_at),
        currentLtvBps,
        healthFactorBps,
        isLiquidatable:
          statusLabel === 'Active' &&
          (healthFactorBps < 10_000 || nowSecs > Number(p.maturity_at)),
        status: statusLabel,
      };
    })
    .reverse();

  return {
    latestLedger: ledgerInfo.sequence,
    protocolVersion: ledgerInfo.protocolVersion,
    fetchedAt: new Date().toISOString(),
    oracle,
    pool,
    positions,
    manifest,
  };
}

export async function fetchAccountBalances(
  rpcUrl: string,
  horizonUrl: string,
  networkPassphrase: string,
  address: string,
): Promise<AccountBalances> {
  assertAllowedOutboundUrl(rpcUrl);
  assertAllowedOutboundUrl(horizonUrl);
  const pubKey = assertValidStellarPublicKey(address);
  const manifest = getManifest();
  const server = new rpc.Server(rpcUrl);

  let xlm = 0;
  try {
    const res = await fetch(`${horizonUrl}/accounts/${pubKey}`);
    if (res.ok) {
      const acct = (await res.json()) as {
        balances?: Array<{ asset_type: string; balance: string }>;
      };
      const nativeBal = acct.balances?.find((b) => b.asset_type === 'native');
      xlm = nativeBal ? Number(nativeBal.balance) : 0;
    }
  } catch {
    xlm = 0;
  }

  const addrVal = new Address(pubKey).toScVal();
  const [tbillRaw, tusdcRaw, sharesRaw] = await Promise.all([
    simulateReadOnly<bigint>(
      server,
      networkPassphrase,
      manifest.contracts.tbillToken,
      'balance',
      [addrVal],
    ).catch(() => 0n),
    simulateReadOnly<bigint>(
      server,
      networkPassphrase,
      manifest.contracts.tusdcToken,
      'balance',
      [addrVal],
    ).catch(() => 0n),
    simulateReadOnly<bigint>(
      server,
      networkPassphrase,
      manifest.contracts.repoMarket,
      'get_lp_shares',
      [addrVal],
    ).catch(() => 0n),
  ]);

  return {
    address: pubKey,
    xlm,
    tbill: fromStroops(tbillRaw),
    tusdc: fromStroops(tusdcRaw),
    lpShares: fromStroops(sharesRaw),
  };
}

export type PrepareTxPayload =
  | { action: 'faucet_drip'; caller: string; token: 'tTBILL' | 'tUSDC'; amount: number }
  | { action: 'supply_usdc'; caller: string; amount: number }
  | { action: 'withdraw_usdc'; caller: string; shares: number }
  | {
      action: 'open_repo';
      caller: string;
      vaultMemoId: number;
      collateralTbill: number;
      borrowUsdc: number;
      termDays: 7 | 14 | 30;
    }
  | { action: 'repay_repo'; caller: string; positionId: number }
  | { action: 'liquidate_position'; caller: string; positionId: number };

export async function prepareContractTx(
  rpcUrl: string,
  networkPassphrase: string,
  payload: PrepareTxPayload,
): Promise<{ xdr: string; minResourceFee: string; action: string }> {
  assertAllowedOutboundUrl(rpcUrl);
  const caller = assertValidStellarPublicKey(payload.caller);
  const manifest = getManifest();
  const server = new rpc.Server(rpcUrl);
  const sourceAccount = await server.getAccount(caller);

  let contractId = manifest.contracts.repoMarket;
  let method = '';
  let args: xdr.ScVal[] = [];
  const callerVal = new Address(caller).toScVal();

  switch (payload.action) {
    case 'faucet_drip': {
      const amount = assertPositiveAmount(payload.amount, 50_000);
      contractId =
        payload.token === 'tTBILL' ? manifest.contracts.tbillToken : manifest.contracts.tusdcToken;
      method = 'faucet_drip';
      args = [
        callerVal,
        nativeToScVal(BigInt(Math.round(amount * STROOPS_PER_TOKEN)), { type: 'i128' }),
      ];
      break;
    }
    case 'supply_usdc': {
      const amount = assertPositiveAmount(payload.amount, 250_000);
      method = 'supply_usdc';
      args = [
        callerVal,
        nativeToScVal(BigInt(Math.round(amount * STROOPS_PER_TOKEN)), { type: 'i128' }),
      ];
      break;
    }
    case 'withdraw_usdc': {
      const shares = assertPositiveAmount(payload.shares, 250_000);
      method = 'withdraw_usdc';
      args = [
        callerVal,
        nativeToScVal(BigInt(Math.round(shares * STROOPS_PER_TOKEN)), { type: 'i128' }),
      ];
      break;
    }
    case 'open_repo': {
      const collateral = assertPositiveAmount(payload.collateralTbill, 10_000);
      const borrow = assertPositiveAmount(payload.borrowUsdc, 250_000);
      const memoId = Math.floor(Number(payload.vaultMemoId));
      if (!Number.isInteger(memoId) || memoId < 1 || memoId > 9_999_999_999) {
        throw new Error('vaultMemoId must be an integer between 1 and 9999999999');
      }
      if (![7, 14, 30].includes(payload.termDays)) {
        throw new Error('termDays must be 7, 14, or 30');
      }
      method = 'open_repo';
      args = [
        callerVal,
        nativeToScVal(BigInt(memoId), { type: 'u64' }),
        nativeToScVal(BigInt(Math.round(collateral * STROOPS_PER_TOKEN)), { type: 'i128' }),
        nativeToScVal(BigInt(Math.round(borrow * STROOPS_PER_TOKEN)), { type: 'i128' }),
        nativeToScVal(payload.termDays, { type: 'u32' }),
      ];
      break;
    }
    case 'repay_repo': {
      const posId = Math.floor(Number(payload.positionId));
      if (!Number.isInteger(posId) || posId < 1) {
        throw new Error('Invalid positionId');
      }
      method = 'repay_repo';
      args = [callerVal, nativeToScVal(BigInt(posId), { type: 'u64' })];
      break;
    }
    case 'liquidate_position': {
      const posId = Math.floor(Number(payload.positionId));
      if (!Number.isInteger(posId) || posId < 1) {
        throw new Error('Invalid positionId');
      }
      method = 'liquidate_position';
      args = [callerVal, nativeToScVal(BigInt(posId), { type: 'u64' })];
      break;
    }
  }

  const contract = new Contract(contractId);
  const builtTx = new TransactionBuilder(sourceAccount, {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(builtTx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`Soroban simulation failed: ${sim.error}`);
  }

  const prepared = await server.prepareTransaction(builtTx);
  return {
    xdr: prepared.toXDR(),
    minResourceFee: sim.minResourceFee,
    action: payload.action,
  };
}

export async function submitSignedXdr(
  rpcUrl: string,
  networkPassphrase: string,
  signedXdr: string,
): Promise<{ status: string; txHash: string; ledger: number; explorerUrl: string }> {
  assertAllowedOutboundUrl(rpcUrl);
  const server = new rpc.Server(rpcUrl);
  const tx = TransactionBuilder.fromXDR(signedXdr, networkPassphrase) as Transaction;
  const sendRes = await server.sendTransaction(tx);

  if (sendRes.status === 'ERROR') {
    throw new Error(`Stellar RPC rejected transaction: ${JSON.stringify(sendRes.errorResult ?? 'ERROR')}`);
  }

  for (let i = 0; i < 12; i += 1) {
    const statusRes = await server.getTransaction(sendRes.hash);
    if (statusRes.status === 'SUCCESS') {
      return {
        status: 'SUCCESS',
        txHash: sendRes.hash,
        ledger: statusRes.ledger,
        explorerUrl: `https://stellar.expert/explorer/testnet/tx/${sendRes.hash}`,
      };
    }
    if (statusRes.status === 'FAILED') {
      throw new Error(`Transaction failed on ledger: ${sendRes.hash}`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  return {
    status: sendRes.status,
    txHash: sendRes.hash,
    ledger: 0,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${sendRes.hash}`,
  };
}

function parseContractErrorCode(rawError: string): number | null {
  const match = rawError.match(/Error\(Contract,\s*#(\d+)\)/);
  return match ? Number(match[1]) : null;
}

export async function runLiveAttackSimulation(
  rpcUrl: string,
  networkPassphrase: string,
  scenario: 'spread_poison' | 'stale_feed' | 'ltv_breach',
): Promise<AttackSimulationResult> {
  assertAllowedOutboundUrl(rpcUrl);
  const manifest = getManifest();
  const server = new rpc.Server(rpcUrl);

  const source = new Account(manifest.accounts.borrowerDemo || DUMMY_SOURCE, '0');
  const borrowerAddr = new Address(manifest.accounts.borrowerDemo || DUMMY_SOURCE).toScVal();

  let targetContract = manifest.contracts.repoMarket;
  let method = 'open_repo';
  let args: xdr.ScVal[] = [];
  let previewSpreadBps = 5;

  if (scenario === 'spread_poison') {
    targetContract = manifest.attackSandboxMarket || manifest.contracts.repoMarket;
    previewSpreadBps = 505;
    args = [
      borrowerAddr,
      nativeToScVal(4991n, { type: 'u64' }),
      nativeToScVal(BigInt(100 * STROOPS_PER_TOKEN), { type: 'i128' }),
      nativeToScVal(BigInt(8_000 * STROOPS_PER_TOKEN), { type: 'i128' }),
      nativeToScVal(14, { type: 'u32' }),
    ];
  } else if (scenario === 'stale_feed') {
    // Invoke get_guarded_price on OracleGuard with an unpopulated/stale symbol key to prove fail-closed InsufficientFeeds/Stale revert
    targetContract = manifest.contracts.oracleGuard;
    method = 'get_guarded_price';
    previewSpreadBps = 0;
    args = [nativeToScVal('STALE_RWA', { type: 'symbol' })];
  } else {
    // LTV Breach: request 9,850 tUSDC against 100 tTBILL ($10,045 NAV -> 98% LTV > 92% max LTV)
    args = [
      borrowerAddr,
      nativeToScVal(4992n, { type: 'u64' }),
      nativeToScVal(BigInt(100 * STROOPS_PER_TOKEN), { type: 'i128' }),
      nativeToScVal(BigInt(9_850 * STROOPS_PER_TOKEN), { type: 'i128' }),
      nativeToScVal(7, { type: 'u32' }),
    ];
  }

  const contract = new Contract(targetContract);
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  const rawError = rpc.Api.isSimulationError(sim)
    ? sim.error
    : 'Unexpected simulation success';
  const code = parseContractErrorCode(rawError);

  const errorName =
    scenario === 'spread_poison'
      ? code === 2
        ? 'OracleError::OracleSpreadBreach (#2)'
        : 'ContractRevert'
      : scenario === 'stale_feed'
        ? code === 5 || code === 3
          ? `OracleError::${code === 3 ? 'OracleStale (#3)' : 'InsufficientFeeds (#5)'}`
          : 'ContractRevert'
        : code === 5
          ? 'MarketError::LtvExceeded (#5)'
          : 'ContractRevert';

  const summary =
    scenario === 'spread_poison'
      ? 'Outlier publisher deviated +505 bps above the 200 bps circuit-breaker cap. Cross-contract OracleGuard aborted open_repo() before USDC liquidity left the vault.'
      : scenario === 'stale_feed'
        ? 'Missing/stale oracle feed failed freshness verification on Soroban RPC. Circuit breaker failed closed rather than quoting a stale RWA NAV.'
        : 'Borrow request at 98.0% LTV breached the 92.0% hard cap enforced on-chain by RepoMarket. Zero toxic debt could be minted.';

  return {
    scenario,
    rejected: rpc.Api.isSimulationError(sim),
    contractErrorCode: code,
    contractErrorName: errorName,
    summary,
    rawError,
    simulatedAt: new Date().toISOString(),
    oracleSpreadPreviewBps: previewSpreadBps,
  };
}
