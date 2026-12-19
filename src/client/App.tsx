import { useCallback, useEffect, useState } from 'react';
import {
  FileCheck2,
  Landmark,
  RefreshCw,
  Search,
  ShieldAlert,
  Vault,
  Wallet,
  Zap,
} from 'lucide-react';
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
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        setCmdQuery('');
        return;
      }
      if (e.key === 'Escape' && cmdOpen) {
        setCmdOpen(false);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '1') setTab('desk');
      if (e.key === '2') setTab('liquidity');
      if (e.key === '3') setTab('oracle');
      if (e.key === '4') setTab('proof');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cmdOpen]);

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
      const prepared = await prepareTx({ ...payload, caller: wallet.address });
      const passphrase = snapshot?.manifest.networkPassphrase || 'Test SDF Network ; September 2015';
      const signedXdr = await wallet.signXdr(prepared.xdr, passphrase);
      const res = await submitTx(signedXdr);
      setTxNotice({
        text: `${prepared.action} confirmed on ledger #${res.ledger} (${res.txHash.slice(0, 10)}…)`,
        url: res.explorerUrl,
      });
      await Promise.all([refreshMarket(), refreshBalances(wallet.address)]);
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setTxBusy(null);
    }
  }

  const navItems: Array<{ id: TabId; label: string; key: string; icon: typeof Landmark }> = [
    { id: 'desk', label: 'Repo Desk', key: '1', icon: Landmark },
    { id: 'liquidity', label: 'tUSDC Vault', key: '2', icon: Vault },
    { id: 'oracle', label: 'OracleGuard Lab', key: '3', icon: ShieldAlert },
    { id: 'proof', label: 'On-Chain Proof', key: '4', icon: FileCheck2 },
  ];

  const commands = [
    { label: 'Go to Repo Desk', key: '1', run: () => setTab('desk') },
    { label: 'Go to tUSDC Liquidity Vault', key: '2', run: () => setTab('liquidity') },
    { label: 'Open OracleGuard & Soroban Attack Lab', key: '3', run: () => setTab('oracle') },
    { label: 'Inspect Deployed Testnet Contracts & Proof', key: '4', run: () => setTab('proof') },
    { label: 'Fund 1-Click Friendbot Testnet Signer', key: 'F', run: () => void handleConnectSession() },
    { label: 'Refresh Live Stellar Testnet Ledger', key: 'R', run: () => void refreshMarket() },
  ].filter((c) => c.label.toLowerCase().includes(cmdQuery.trim().toLowerCase()));

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary Navigation">
        <div>
          <BrandMark />
          <nav className="nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="nav-item"
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                >
                  <span className="nav-item-label">
                    <Icon size={15} aria-hidden="true" />
                    {item.label}
                  </span>
                  <kbd className="keycap">{item.key}</kbd>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-footer-title">STELLAR TESTNET</div>
          <div className="sidebar-footer-row">
            <span>Protocol</span>
            <span className="mono">P{snapshot?.protocolVersion ?? 30}</span>
          </div>
          <div className="sidebar-footer-row">
            <span>Ledger</span>
            <span className="mono tabular-nums">#{snapshot?.latestLedger ?? '…'}</span>
          </div>
        </div>
      </aside>

      <div className="workspace-column">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-crumb">TIDEMARK / {tab.toUpperCase()}</span>
            <span className={`status-pill ${snapshot?.oracle.healthy ? 'ok' : 'warn'}`}>
              ORACLE {snapshot?.oracle.healthy ? 'HEALTHY' : 'SYNCING'} · {snapshot?.oracle.spreadBps ?? 0} BPS
            </span>
          </div>

          <div className="topbar-actions">
            <button type="button" className="btn" onClick={() => setCmdOpen(true)} aria-label="Open command palette">
              <Search size={14} aria-hidden="true" />
              <kbd className="keycap">⌘K</kbd>
            </button>
            <button type="button" className="btn" onClick={() => void refreshMarket()} aria-label="Refresh ledger">
              <RefreshCw size={14} aria-hidden="true" />
            </button>
            {wallet ? (
              <span className="status-pill ok tabular-nums">
                {wallet.mode === 'session' ? 'SESSION' : 'FREIGHTER'} {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
                {balances && ` · ${balances.tbill.toLocaleString()} tTBILL · ${balances.tusdc.toLocaleString()} tUSDC`}
              </span>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={Boolean(walletBusy)}
                  onClick={handleConnectSession}
                >
                  <Zap size={14} aria-hidden="true" />
                  {walletBusy === 'session' ? 'Funding…' : '1-Click Testnet Signer'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={Boolean(walletBusy)}
                  onClick={handleConnectFreighter}
                >
                  <Wallet size={14} aria-hidden="true" />
                  {walletBusy === 'freighter' ? 'Connecting…' : 'Freighter'}
                </button>
              </>
            )}
          </div>
        </header>

        <main className="content-area">
          <section className="editorial-lead">
            <div>
              <h1>Treasury Repo &amp; Instant Liquidity Ledger</h1>
              <p>
                Post tokenized T-Bills on Stellar Protocol 30 and settle deterministic tUSDC liquidity under a live 3-feed OracleGuard quorum.
              </p>
            </div>
            <span className="mono" style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
              SETTLEMENT: SOROBAN TESTNET · P{snapshot?.protocolVersion ?? 30}
            </span>
          </section>

          {txNotice && (
            <div role="status" className="decision-card">
              <span>{txNotice.text}</span>
              {txNotice.url && (
                <a href={txNotice.url} target="_blank" rel="noreferrer">
                  Inspect confirmed transaction on Stellar Expert ↗
                </a>
              )}
            </div>
          )}
          {txError && (
            <div role="alert" className="status-pill danger">
              {txError}
            </div>
          )}
          {loadError && (
            <div role="alert" className="status-pill danger">
              {loadError}
            </div>
          )}

          {!snapshot && !loadError && (
            <div className="panel">
              <div className="panel-body">Synchronizing live Soroban Testnet ledger state…</div>
            </div>
          )}

          {snapshot && (
            <>
              <section className="kpi-strip" aria-label="Market Telemetry">
                <div className="kpi-cell">
                  <span className="kpi-label">TBILL Guarded Median</span>
                  <span className="kpi-value">${snapshot.oracle.medianUsd.toFixed(4)}</span>
                  <span className="kpi-meta">3-feed quorum · TTL 7d</span>
                </div>
                <div className="kpi-cell">
                  <span className="kpi-label">Oracle Spread</span>
                  <span className="kpi-value">{snapshot.oracle.spreadBps} bps</span>
                  <span className="kpi-meta">Breaker at {snapshot.oracle.maxSpreadBps} bps</span>
                </div>
                <div className="kpi-cell">
                  <span className="kpi-label">Vault Liquidity</span>
                  <span className="kpi-value">${snapshot.pool.totalSupplied.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                  <span className="kpi-meta">{snapshot.pool.utilizationPct.toFixed(1)}% utilized</span>
                </div>
                <div className="kpi-cell">
                  <span className="kpi-label">Active Repos</span>
                  <span className="kpi-value">{snapshot.pool.activePositions} / {snapshot.pool.totalPositions}</span>
                  <span className="kpi-meta">Max LTV {snapshot.pool.maxLtvBps / 100}% · Fee {snapshot.pool.protocolFeeBps} bps</span>
                </div>
              </section>

              {tab === 'desk' && (
                <DeskTab
                  snapshot={snapshot}
                  balances={balances}
                  busy={txBusy}
                  onConnectSession={handleConnectSession}
                  onExecute={handleExecute}
                />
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

      {cmdOpen && (
        <div className="cmd-backdrop">
          <dialog open className="cmd-dialog" aria-label="Command palette">
            <div style={{ display: 'flex', alignItems: 'center', borderBlockEnd: '1px solid var(--border-hairline)' }}>
              <input
                type="search"
                autoFocus
                className="cmd-input"
                style={{ borderBlockEnd: 'none' }}
                placeholder="Jump to desk, run attack lab, or fund Testnet signer…"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
              />
              <button type="button" className="btn" style={{ marginInlineEnd: '8px' }} onClick={() => setCmdOpen(false)}>
                Esc
              </button>
            </div>
            <div className="cmd-list">
              {commands.map((cmd) => (
                <button
                  key={cmd.label}
                  type="button"
                  className="cmd-item"
                  onClick={() => {
                    cmd.run();
                    setCmdOpen(false);
                  }}
                >
                  <span>{cmd.label}</span>
                  <kbd className="keycap">{cmd.key}</kbd>
                </button>
              ))}
            </div>
          </dialog>
        </div>
      )}
    </div>
  );
}
