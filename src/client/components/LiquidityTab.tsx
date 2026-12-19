import { useState } from 'react';
import type { AccountBalances, MarketSnapshot } from '../../shared/types';

interface Props {
  snapshot: MarketSnapshot;
  balances: AccountBalances | null;
  busy: string | null;
  onExecute: (action: string, payload: Record<string, unknown>) => Promise<void>;
}

export function LiquidityTab({ snapshot, balances, busy, onExecute }: Props) {
  const [supplyAmount, setSupplyAmount] = useState('5000');

  return (
    <div className="desk-split">
      <section className="panel" aria-label="Vault Accounting">
        <div className="panel-header">
          <h2 className="panel-title">tUSDC Vault Accounting</h2>
          <span className="status-pill ok">SHARE PRICE ${snapshot.pool.sharePrice.toFixed(4)}</span>
        </div>
        <div className="panel-body">
          <div className="metrics-preview">
            <div className="preview-item">
              <span className="preview-k">Total Supplied</span>
              <span className="preview-v">${snapshot.pool.totalSupplied.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            </div>
            <div className="preview-item">
              <span className="preview-k">Available Liquidity</span>
              <span className="preview-v">${snapshot.pool.availableLiquidity.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            </div>
            <div className="preview-item">
              <span className="preview-k">Utilization</span>
              <span className="preview-v">{snapshot.pool.utilizationPct.toFixed(2)}%</span>
            </div>
            <div className="preview-item">
              <span className="preview-k">Protocol Fees Earned</span>
              <span className="preview-v">${snapshot.pool.totalFeesEarned.toFixed(2)}</span>
            </div>
            <div className="preview-item">
              <span className="preview-k">Your LP Shares</span>
              <span className="preview-v">{balances ? balances.lpShares.toLocaleString() : '—'}</span>
            </div>
            <div className="preview-item">
              <span className="preview-k">Your tUSDC Balance</span>
              <span className="preview-v">{balances ? balances.tusdc.toLocaleString() : '—'}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Supply Liquidity">
        <div className="panel-header">
          <h2 className="panel-title">Supply tUSDC Liquidity</h2>
        </div>
        <div className="panel-body">
          <div className="field-group">
            <label className="field-label" htmlFor="tm-supply">
              <span>Amount (tUSDC)</span>
              <span className="mono">7 decimals</span>
            </label>
            <input
              id="tm-supply"
              type="number"
              min="1"
              step="500"
              className="input tabular-nums"
              value={supplyAmount}
              onChange={(e) => setSupplyAmount(e.target.value)}
            />
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="btn"
              disabled={Boolean(busy) || !balances}
              onClick={() => onExecute('faucet_usdc', { action: 'faucet_drip', token: 'tUSDC', amount: 10000 })}
            >
              {busy === 'faucet_usdc' ? 'Minting…' : 'Faucet +10,000 tUSDC'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(busy) || !balances || !(Number(supplyAmount) > 0)}
              onClick={() => onExecute('supply_usdc', { action: 'supply_usdc', amount: Number(supplyAmount) })}
            >
              {busy === 'supply_usdc' ? 'Supplying…' : 'Supply tUSDC'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
