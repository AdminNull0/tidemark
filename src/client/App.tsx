import { useCallback, useEffect, useState } from 'react';
import type { AccountBalances, MarketSnapshot } from '../shared/types';
import { BrandMark } from './components/BrandMark';
import { DeskTab } from './components/DeskTab';
import { LiquidityTab } from './components/LiquidityTab';
import { OracleLabTab } from './components/OracleLabTab';
import { ProofTab } from './components/ProofTab';
import { fetchAccount, fetchMarketState, prepareTx, submitTx } from './lib/api';
import {
  connectFreighterWallet,
  createFriendbotSessionWallet,
  type ActiveWallet,
} from './lib/wallet';

type TabId = 'desk' | 'liquidity' | 'oracle' | 'proof';

export function App() {
  const [tab, setTab] = useState<TabId>('desk');
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<ActiveWallet | null>(null);
  const [balances, setBalances] = useState<AccountBalances | null>(null);
  const [walletBusy, setWalletBusy] = useState<string | null>(null);

  const [txBusy, setTxBusy] = useState<string | null>(null);
  const [txNotice, setTxNotice] = useState<{ text: string; url?: string } | null>(null);
  const [txError, setTxError] = useState<string | null>(null);

  const refreshMarket = useCallback(async () => {
    try {
      const data = await fetchMarketState();
      setSnapshot(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach Stellar Testnet');
    }
  }, []);

  const refreshBalances = useCallback(async (addr: string) => {
    try {
      const b = await fetchAccount(addr);
      setBalances(b);
    } catch {
      setBalances(null);
    }
  }, []);

  useEffect(() => {
    void refreshMarket();
  }, [refreshMarket]);

  async function handleConnectSession() {
    setWalletBusy('session');
    setTxError(null);
    try {
      const w = await createFriendbotSessionWallet();
      setWallet(w);
      await refreshBalances(w.address);
      setTxNotice({ text: `Funded ephemeral Testnet signer ${w.address.slice(0, 8)}… via Friendbot.` });
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Friendbot signer setup failed');
    } finally {
      setWalletBusy(null);
    }
  }

  async function handleConnectFreighter() {
    setWalletBusy('freighter');
    setTxError(null);
    try {
      const w = await connectFreighterWallet();
      setWallet(w);
      await refreshBalances(w.address);
      setTxNotice({ text: `Connected Freighter ${w.address.slice(0, 8)}…` });
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Freighter connection failed');
    } finally {
      setWalletBusy(null);
    }
  }

  async function handleExecute(actionKey: string, payload: Record<string, unknown>) {
    if (!wallet) {
      setTxError('Connect a Testnet Session Signer or Freighter wallet first.');
      return;
    }
    setTxBusy(actionKey);
    setTxError(null);
    setTxNotice(null);
    try {
      const prepared = await prepareTx({ ...payload, source: wallet.address });
      const signedXdr = await wallet.signXdr(prepared.xdr, prepared.networkPassphrase);
      const res = await submitTx(signedXdr);
      setTxNotice({
        text: `${prepared.summary} confirmed on ledger #${res.ledger} (${res.txHash.slice(0, 10)}…)`,
        url: res.explorerUrl,
      });
      await Promise.all([refreshMarket(), refreshBalances(wallet.address)]);
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setTxBusy(null);
    }
  }

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: 'desk', label: 'Repo Desk' },
    { id: 'liquidity', label: 'tUSDC Vault' },
    { id: 'oracle', label: 'OracleGuard & Attack Lab' },
    { id: 'proof', label: 'On-Chain Proof' },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary Navigation">
        <div>
          <BrandMark />
          <nav className="nav-list">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${tab === item.id ? 'active' : ''}`}
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
                style={{
                  background: tab === item.id ? 'var(--surface-recessed)' : 'transparent',
                  color: tab === item.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  textAlign: 'start',
                  borderRadius: '4px',
                }}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div style={{ paddingBlockStart: '12px', borderBlockStart: '1px solid var(--border-hairline)', fontSize: '11px', color: 'var(--text-muted)' }}>
          <div className="mono">STELLAR TESTNET · P{snapshot?.protocolVersion ?? 30}</div>
          <div className="mono tabular-nums">Ledger #{snapshot?.latestLedger ?? '…'}</div>
        </div>
      </aside>

      <main style={{ padding: '20px', maxInlineSize: '1160px', inlineSize: '100%' }}>
        <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBlockEnd: '18px', paddingBlockEnd: '14px', borderBlockEnd: '1px solid var(--border-hairline)' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '18px', letterSpacing: '-0.01em' }}>
              TideMark Institutional RWA Repo Terminal
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              3-Feed OracleGuard · Protocol 30 Muxed Vaults · Live Soroban Testnet Settlement
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {wallet ? (
              <div className="mono tabular-nums" style={{ fontSize: '12px', padding: '6px 10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
                {wallet.mode === 'session' ? 'Session' : 'Freighter'}: {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
                {balances && ` · ${balances.tbill.toLocaleString()} tTBILL · ${balances.tusdc.toLocaleString()} tUSDC`}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={Boolean(walletBusy)}
                  onClick={handleConnectSession}
                  style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--accent-primary)', color: 'var(--surface-canvas)', fontWeight: 600, border: 'none', borderRadius: '4px' }}
                >
                  {walletBusy === 'session' ? 'Funding via Friendbot…' : '1-Click Testnet Signer'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(walletBusy)}
                  onClick={handleConnectFreighter}
                  style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
                >
                  {walletBusy === 'freighter' ? 'Connecting…' : 'Connect Freighter'}
                </button>
              </>
            )}
          </div>
        </header>

        {txNotice && (
          <div role="status" style={{ marginBlockEnd: '14px', padding: '10px 12px', background: 'var(--surface-recessed)', border: '1px solid var(--accent-primary)', borderRadius: '4px', fontSize: '12px' }}>
            <span>{txNotice.text}</span>
            {txNotice.url && (
              <>
                {' '}
                <a href={txNotice.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>
                  View on Stellar Expert ↗
                </a>
              </>
            )}
          </div>
        )}
        {txError && (
          <div role="alert" style={{ marginBlockEnd: '14px', padding: '10px 12px', background: 'var(--surface-recessed)', border: '1px solid var(--status-danger)', borderRadius: '4px', fontSize: '12px', color: 'var(--status-danger)' }}>
            {txError}
          </div>
        )}

        {loadError && (
          <div role="alert" style={{ padding: '14px', border: '1px solid var(--status-danger)', borderRadius: '4px' }}>
            {loadError}
          </div>
        )}

        {!snapshot && !loadError && (
          <div style={{ padding: '24px', color: 'var(--text-muted)' }}>Loading live Stellar Testnet state…</div>
        )}

        {snapshot && (
          <>
            <section aria-label="Market Telemetry" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px', marginBlockEnd: '18px' }}>
              <div style={{ padding: '12px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>TBILL Guarded Median</div>
                <div className="mono tabular-nums" style={{ fontSize: '18px', fontWeight: 600 }}>${snapshot.oracle.medianUsd.toFixed(4)}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Oracle Spread</div>
                <div className="mono tabular-nums" style={{ fontSize: '18px', fontWeight: 600 }}>{snapshot.oracle.spreadBps} / {snapshot.oracle.maxSpreadBps} bps</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pool Liquidity</div>
                <div className="mono tabular-nums" style={{ fontSize: '18px', fontWeight: 600 }}>${snapshot.pool.totalSupplied.toLocaleString()}</div>
              </div>
              <div style={{ padding: '12px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Active Repos</div>
                <div className="mono tabular-nums" style={{ fontSize: '18px', fontWeight: 600 }}>{snapshot.pool.activePositions} / {snapshot.pool.totalPositions}</div>
              </div>
            </section>

            {tab === 'desk' && (
              <DeskTab snapshot={snapshot} balances={balances} busy={txBusy} onExecute={handleExecute} />
            )}
            {tab === 'liquidity' && (
              <LiquidityTab snapshot={snapshot} balances={balances} busy={txBusy} onExecute={handleExecute} />
            )}
            {tab === 'oracle' && <OracleLabTab snapshot={snapshot} />}
            {tab === 'proof' && <ProofTab snapshot={snapshot} />}
          </>
        )}
      </main>
    </div>
  );
}
