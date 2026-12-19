import { useState } from 'react';
import type { AccountBalances, MarketSnapshot } from '../../shared/types';
import { deriveMuxedVaultAddress } from '../../shared/muxed';

interface Props {
  snapshot: MarketSnapshot;
  balances: AccountBalances | null;
  busy: string | null;
  onConnectSession: () => Promise<void>;
  onExecute: (action: string, payload: Record<string, unknown>) => Promise<void>;
}

export function DeskTab({ snapshot, balances, busy, onConnectSession, onExecute }: Props) {
  const [collateral, setCollateral] = useState('5000');
  const [borrow, setBorrow] = useState('3500');
  const [termDays, setTermDays] = useState<7 | 14 | 30>(14);
  const [vaultMemoId, setVaultMemoId] = useState('2048');

  const colNum = Number(collateral) || 0;
  const borrowNum = Number(borrow) || 0;
  const nav = snapshot.oracle.medianUsd || 1.042;
  const colUsd = colNum * nav;
  const ltvPct = colUsd > 0 ? (borrowNum / colUsd) * 100 : 0;
  const maxLtvPct = snapshot.pool.maxLtvBps / 100;
  const ltvValid = colNum > 0 && borrowNum > 0 && ltvPct <= maxLtvPct;
  const aprLabel = termDays === 7 ? '5.80%' : termDays === 14 ? '6.20%' : '6.80%';
  const muxedAddr = deriveMuxedVaultAddress(snapshot.manifest.accounts.admin, Number(vaultMemoId) || 1);

  return (
    <>
      <section className="workflow-strip" aria-label="Quickstart Execution Steps">
        <div className="workflow-step">
          <div className="workflow-step-head">
            <span className="workflow-idx">01 · FUND SIGNER</span>
            <span className={`status-pill ${balances ? 'ok' : ''}`}>{balances ? 'READY' : 'STEP 1'}</span>
          </div>
          <p className="workflow-desc">Create an in-memory Testnet keypair funded via Friendbot, or connect Freighter.</p>
          {!balances && (
            <button type="button" className="btn" disabled={Boolean(busy)} onClick={onConnectSession}>
              1-Click Friendbot Signer
            </button>
          )}
        </div>
        <div className="workflow-step">
          <div className="workflow-step-head">
            <span className="workflow-idx">02 · MINT COLLATERAL</span>
            <span className={`status-pill ${balances && balances.tbill > 0 ? 'ok' : ''}`}>
              {balances ? `${balances.tbill.toLocaleString()} tTBILL` : 'STEP 2'}
            </span>
          </div>
          <p className="workflow-desc">Drip tokenized T-Bills on Stellar Testnet directly from the `tTBILL` Soroban contract.</p>
          <button
            type="button"
            className="btn"
            disabled={Boolean(busy) || !balances}
            onClick={() => onExecute('faucet_tbill', { action: 'faucet_drip', token: 'tbill', amount: 10000 })}
          >
            {busy === 'faucet_tbill' ? 'Minting…' : 'Faucet +10,000 tTBILL'}
          </button>
        </div>
        <div className="workflow-step">
          <div className="workflow-step-head">
            <span className="workflow-idx">03 · SETTLE REPO</span>
            <span className="status-pill ok">ORACLE {snapshot.oracle.spreadBps} BPS</span>
          </div>
          <p className="workflow-desc">Borrow tUSDC against tTBILL with atomic 3-feed OracleGuard verification & muxed routing.</p>
        </div>
      </section>

      <div className="desk-split">
        <section className="panel" aria-label="Live On-Chain Repo Positions">
          <div className="panel-header">
            <h2 className="panel-title">Live On-Chain Repo Positions ({snapshot.positions.length})</h2>
            <span className="status-pill ok">LEDGER #{snapshot.latestLedger}</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Borrower</th>
                  <th>Muxed Vault</th>
                  <th className="num">Collateral</th>
                  <th className="num">Debt (tUSDC)</th>
                  <th className="num">Health</th>
                  <th>Status</th>
                  <th className="num">Action</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.positions.map((pos) => {
                  const hfPct = Math.min(100, Math.round((pos.healthFactorBps / 15000) * 100));
                  const hfClass = pos.healthFactorBps < 11000 ? 'danger' : pos.healthFactorBps < 12500 ? 'warn' : '';
                  return (
                    <tr key={pos.id}>
                      <td className="mono">#{pos.id}</td>
                      <td className="hash-cell">{pos.borrower.slice(0, 6)}…{pos.borrower.slice(-4)}</td>
                      <td className="mono">M…#{pos.vaultMemoId}</td>
                      <td className="num">{pos.collateralTbill.toLocaleString()} tTBILL</td>
                      <td className="num">${pos.totalDebtUsdc.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                      <td className="num">
                        <span className="hf-track" aria-hidden="true">
                          <span className={`hf-fill ${hfClass}`} style={{ inlineSize: `${hfPct}%` }} />
                        </span>
                        {(pos.currentLtvBps / 100).toFixed(1)}%
                      </td>
                      <td>
                        <span className={`status-pill ${pos.status === 'Active' ? 'ok' : ''}`}>{pos.status}</span>
                      </td>
                      <td className="num">
                        {pos.status === 'Active' && balances && pos.borrower === balances.address ? (
                          <button
                            type="button"
                            className="btn"
                            disabled={Boolean(busy)}
                            onClick={() => onExecute(`repay_${pos.id}`, { action: 'repay_repo', positionId: pos.id })}
                          >
                            {busy === `repay_${pos.id}` ? 'Repaying…' : 'Repay'}
                          </button>
                        ) : (
                          <span className="mono">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" aria-label="Open Guarded Repo Order Ticket">
          <div className="panel-header">
            <h2 className="panel-title">Repo Order Ticket</h2>
            <div className="segmented" role="group" aria-label="Repo Term Days">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={termDays === d}
                  onClick={() => setTermDays(d)}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          <div className="panel-body">
            <div className="field-group">
              <label className="field-label" htmlFor="tm-col">
                <span>Collateral (tTBILL)</span>
                <span className="mono">NAV ${nav.toFixed(4)}</span>
              </label>
              <input
                id="tm-col"
                type="number"
                min="1"
                step="100"
                className="input tabular-nums"
                value={collateral}
                onChange={(e) => setCollateral(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="tm-borrow">
                <span>Borrow Principal (tUSDC)</span>
                <span className="mono">Max LTV {maxLtvPct.toFixed(0)}%</span>
              </label>
              <input
                id="tm-borrow"
                type="number"
                min="1"
                step="100"
                className="input tabular-nums"
                value={borrow}
                onChange={(e) => setBorrow(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="tm-memo">
                <span>Protocol 30 Muxed Vault Memo ID</span>
                <span className="mono">{muxedAddr.slice(0, 10)}…</span>
              </label>
              <input
                id="tm-memo"
                type="number"
                min="1"
                className="input tabular-nums"
                value={vaultMemoId}
                onChange={(e) => setVaultMemoId(e.target.value)}
              />
            </div>

            <div className="metrics-preview">
              <div className="preview-item">
                <span className="preview-k">Projected LTV</span>
                <span className="preview-v">{ltvPct.toFixed(2)}%</span>
              </div>
              <div className="preview-item">
                <span className="preview-k">Fixed Term APR</span>
                <span className="preview-v">{aprLabel} ({termDays}d)</span>
              </div>
              <div className="preview-item">
                <span className="preview-k">Collateral Value</span>
                <span className="preview-v">${colUsd.toFixed(2)}</span>
              </div>
              <div className="preview-item">
                <span className="preview-k">Oracle Guard</span>
                <span className="preview-v">{snapshot.oracle.healthy ? 'CLEAR' : 'HALTED'}</span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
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
            >
              {busy === 'open_repo' ? 'Settling on Stellar Testnet…' : 'Open Guarded Repo'}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
