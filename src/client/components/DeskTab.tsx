import { useState } from 'react';
import type { AccountBalances, MarketSnapshot } from '../../shared/types';
import { deriveMuxedVaultAddress } from '../../shared/muxed';

interface Props {
  snapshot: MarketSnapshot;
  balances: AccountBalances | null;
  busy: string | null;
  onExecute: (action: string, payload: Record<string, unknown>) => Promise<void>;
}

export function DeskTab({ snapshot, balances, busy, onExecute }: Props) {
  const [collateral, setCollateral] = useState('5000');
  const [borrow, setBorrow] = useState('3500');
  const [termDays, setTermDays] = useState(14);
  const [vaultMemoId, setVaultMemoId] = useState('2048');

  const colNum = Number(collateral) || 0;
  const borrowNum = Number(borrow) || 0;
  const nav = snapshot.oracle.medianUsd || 1.042;
  const colUsd = colNum * nav;
  const ltvPct = colUsd > 0 ? (borrowNum / colUsd) * 100 : 0;
  const maxLtvPct = snapshot.pool.maxLtvBps / 100;
  const ltvValid = colNum > 0 && borrowNum > 0 && ltvPct <= maxLtvPct;

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <section className="panel" aria-label="Open Guarded Repo">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBlockEnd: '12px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '15px' }}>Open RWA T-Bill Repo</h2>
            <p style={{ margin: '2px 0 0', color: 'var(--text-muted)', fontSize: '12px' }}>
              Cross-contract OracleGuard check · Protocol 30 muxed vault routing
            </p>
          </div>
          <span className="mono tabular-nums" style={{ fontSize: '12px', color: 'var(--accent-primary)' }}>
            NAV ${nav.toFixed(4)} · Max LTV {maxLtvPct.toFixed(0)}%
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
          <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
            <span>Collateral (tTBILL)</span>
            <input
              type="number"
              min="1"
              step="100"
              value={collateral}
              onChange={(e) => setCollateral(e.target.value)}
              className="tabular-nums"
              style={{ padding: '8px 10px', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
            <span>Borrow (tUSDC)</span>
            <input
              type="number"
              min="1"
              step="100"
              value={borrow}
              onChange={(e) => setBorrow(e.target.value)}
              className="tabular-nums"
              style={{ padding: '8px 10px', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
            <span>Term (Days)</span>
            <select
              value={termDays}
              onChange={(e) => setTermDays(Number(e.target.value))}
              style={{ padding: '8px 10px', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
            >
              <option value={7}>7 days · 5.80% APR</option>
              <option value={14}>14 days · 6.20% APR</option>
              <option value={30}>30 days · 6.80% APR</option>
            </select>
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
            <span>Muxed Vault Memo ID</span>
            <input
              type="number"
              min="1"
              value={vaultMemoId}
              onChange={(e) => setVaultMemoId(e.target.value)}
              className="tabular-nums"
              style={{ padding: '8px 10px', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBlockStart: '14px', paddingBlockStart: '12px', borderBlockStart: '1px solid var(--border-hairline)' }}>
          <div className="mono tabular-nums" style={{ fontSize: '12px', color: ltvValid ? 'var(--text-secondary)' : 'var(--status-danger)' }}>
            Projected LTV: {ltvPct.toFixed(2)}% · Collateral Value: ${colUsd.toFixed(2)} · Muxed: {deriveMuxedVaultAddress(snapshot.manifest.accounts.admin, Number(vaultMemoId) || 1).slice(0, 10)}…
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={Boolean(busy) || !balances}
              onClick={() => onExecute('faucet_tbill', { action: 'faucet_drip', token: 'tbill', amount: 10000 })}
              style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
            >
              {busy === 'faucet_tbill' ? 'Minting…' : 'Faucet +10,000 tTBILL'}
            </button>
            <button
              type="button"
              disabled={Boolean(busy) || !balances || !ltvValid}
              onClick={() =>
                onExecute('open_repo', {
                  action: 'open_repo',
                  collateralTbill: colNum,
                  borrowUsdc: borrowNum,
                  termDays,
                  vaultMemoId: Number(vaultMemoId) || 1,
                })
              }
              style={{ padding: '8px 14px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--accent-primary)', color: 'var(--surface-canvas)', fontWeight: 600, border: 'none', borderRadius: '4px' }}
            >
              {busy === 'open_repo' ? 'Executing on Testnet…' : 'Open Guarded Repo'}
            </button>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="On-Chain Repo Positions">
        <h2 style={{ margin: '0 0 12px', fontSize: '15px' }}>Live On-Chain Repo Positions ({snapshot.positions.length})</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ inlineSize: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ textAlign: 'start', borderBlockEnd: '1px solid var(--border-hairline)', color: 'var(--text-muted)' }}>
                <th style={{ padding: '8px 6px', textAlign: 'start' }}>ID</th>
                <th style={{ padding: '8px 6px', textAlign: 'start' }}>Borrower</th>
                <th style={{ padding: '8px 6px', textAlign: 'start' }}>Vault Memo</th>
                <th style={{ padding: '8px 6px', textAlign: 'end' }}>Collateral</th>
                <th style={{ padding: '8px 6px', textAlign: 'end' }}>Debt (tUSDC)</th>
                <th style={{ padding: '8px 6px', textAlign: 'end' }}>LTV</th>
                <th style={{ padding: '8px 6px', textAlign: 'start' }}>Status</th>
                <th style={{ padding: '8px 6px', textAlign: 'end' }}>Action</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {snapshot.positions.map((pos) => (
                <tr key={pos.id} style={{ borderBlockEnd: '1px solid var(--border-hairline)' }}>
                  <td className="mono" style={{ padding: '8px 6px' }}>#{pos.id}</td>
                  <td className="mono" style={{ padding: '8px 6px' }}>{pos.borrower.slice(0, 6)}…{pos.borrower.slice(-4)}</td>
                  <td className="mono" style={{ padding: '8px 6px' }}>M…#{pos.vaultMemoId}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'end' }}>{pos.collateralTbill.toLocaleString()} tTBILL</td>
                  <td style={{ padding: '8px 6px', textAlign: 'end' }}>${pos.totalDebtUsdc.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'end' }}>{(pos.currentLtvBps / 100).toFixed(1)}%</td>
                  <td style={{ padding: '8px 6px' }}>{pos.status}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'end' }}>
                    {pos.status === 'Active' && balances && pos.borrower === balances.address ? (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => onExecute(`repay_${pos.id}`, { action: 'repay_repo', positionId: pos.id })}
                        style={{ padding: '4px 10px', minBlockSize: '28px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
                      >
                        {busy === `repay_${pos.id}` ? 'Repaying…' : 'Repay'}
                      </button>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
