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
    <section className="panel" aria-label="USDC Liquidity Pool">
      <h2 style={{ margin: '0 0 6px', fontSize: '15px' }}>tUSDC Liquidity Vault</h2>
      <p style={{ margin: '0 0 14px', color: 'var(--text-muted)', fontSize: '12px' }}>
        Supply tUSDC to underwrite RWA T-Bill repos and earn deterministic repo APR + protocol settlement fees.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', marginBlockEnd: '14px' }}>
        <div style={{ padding: '10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Supplied</div>
          <div className="mono tabular-nums" style={{ fontSize: '16px', fontWeight: 600 }}>${snapshot.pool.totalSupplied.toLocaleString()}</div>
        </div>
        <div style={{ padding: '10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Available Liquidity</div>
          <div className="mono tabular-nums" style={{ fontSize: '16px', fontWeight: 600 }}>${snapshot.pool.availableLiquidity.toLocaleString()}</div>
        </div>
        <div style={{ padding: '10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Utilization</div>
          <div className="mono tabular-nums" style={{ fontSize: '16px', fontWeight: 600 }}>{snapshot.pool.utilizationPct.toFixed(1)}%</div>
        </div>
        <div style={{ padding: '10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Your LP Shares</div>
          <div className="mono tabular-nums" style={{ fontSize: '16px', fontWeight: 600 }}>{balances ? balances.lpShares.toLocaleString() : '—'}</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
        <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
          <span>Supply Amount (tUSDC)</span>
          <input
            type="number"
            min="1"
            step="500"
            value={supplyAmount}
            onChange={(e) => setSupplyAmount(e.target.value)}
            className="tabular-nums"
            style={{ padding: '8px 10px', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
          />
        </label>
        <button
          type="button"
          disabled={Boolean(busy) || !balances}
          onClick={() => onExecute('faucet_usdc', { action: 'faucet_drip', token: 'tusdc', amount: 10000 })}
          style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
        >
          {busy === 'faucet_usdc' ? 'Minting…' : 'Faucet +10,000 tUSDC'}
        </button>
        <button
          type="button"
          disabled={Boolean(busy) || !balances || !(Number(supplyAmount) > 0)}
          onClick={() => onExecute('supply_usdc', { action: 'supply_usdc', amount: Number(supplyAmount) })}
          style={{ padding: '8px 14px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--accent-primary)', color: 'var(--surface-canvas)', fontWeight: 600, border: 'none', borderRadius: '4px' }}
        >
          {busy === 'supply_usdc' ? 'Supplying…' : 'Supply tUSDC'}
        </button>
      </div>
    </section>
  );
}
