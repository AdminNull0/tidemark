import { useState } from 'react';
import type { AttackSimulationResult, MarketSnapshot, RiskBriefResponse } from '../../shared/types';
import { fetchRiskBrief, simulateAttack } from '../lib/api';

interface Props {
  snapshot: MarketSnapshot;
}

export function OracleLabTab({ snapshot }: Props) {
  const [attackResult, setAttackResult] = useState<AttackSimulationResult | null>(null);
  const [attackBusy, setAttackBusy] = useState<string | null>(null);
  const [attackErr, setAttackErr] = useState<string | null>(null);

  const [brief, setBrief] = useState<RiskBriefResponse | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefErr, setBriefErr] = useState<string | null>(null);

  async function runScenario(scenario: 'spread_poison' | 'stale_feed' | 'ltv_breach') {
    setAttackBusy(scenario);
    setAttackErr(null);
    try {
      const res = await simulateAttack(scenario);
      setAttackResult(res);
    } catch (err) {
      setAttackErr(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setAttackBusy(null);
    }
  }

  async function runBrief() {
    setBriefBusy(true);
    setBriefErr(null);
    try {
      const res = await fetchRiskBrief();
      setBrief(res);
    } catch (err) {
      setBriefErr(err instanceof Error ? err.message : 'Risk brief unavailable');
    } finally {
      setBriefBusy(false);
    }
  }

  const median = snapshot.oracle.medianUsd || 1.042;
  const bandHalf = median * (snapshot.oracle.maxSpreadBps / 20000);
  const minAxis = median - bandHalf * 1.8;
  const maxAxis = median + bandHalf * 1.8;
  const yFor = (price: number) => {
    const ratio = (price - minAxis) / (maxAxis - minAxis || 1);
    return Math.max(22, Math.min(168, 168 - ratio * 146));
  };
  const yMedian = yFor(median);
  const yBandTop = yFor(median + bandHalf);
  const yBandBottom = yFor(median - bandHalf);

  return (
    <div className="desk-split">
      <section className="panel" aria-label="OracleGuard 3-Feed Band Chart">
        <div className="panel-header">
          <h2 className="panel-title">OracleGuard 3-Feed Median &amp; Spread Band</h2>
          <span className={`status-pill ${snapshot.oracle.healthy ? 'ok' : 'danger'}`}>
            {snapshot.oracle.spreadBps} / {snapshot.oracle.maxSpreadBps} BPS
          </span>
        </div>
        <div className="panel-body">
          <svg viewBox="0 0 560 190" className="oracle-svg" role="img" aria-label="OracleGuard 3-feed spread chart">
            <title>OracleGuard 3-Feed Quorum Spread</title>
            <line className="oracle-svg-grid" x1="56" y1="30" x2="540" y2="30" />
            <line className="oracle-svg-grid" x1="56" y1="95" x2="540" y2="95" />
            <line className="oracle-svg-grid" x1="56" y1="160" x2="540" y2="160" />
            <rect
              className="oracle-svg-band"
              x="56"
              y={yBandTop}
              width="484"
              height={Math.max(4, yBandBottom - yBandTop)}
            />
            <line className="oracle-svg-median" x1="56" y1={yMedian} x2="540" y2={yMedian} />
            <text className="oracle-svg-label" x="6" y={yMedian + 4}>${median.toFixed(4)}</text>
            {snapshot.oracle.feeds.map((feed, idx) => {
              const cx = 150 + idx * 145;
              const cy = yFor(feed.priceUsd);
              return (
                <g key={feed.publisher}>
                  <circle className="oracle-svg-dot" cx={cx} cy={cy} r="6" />
                  <text className="oracle-svg-label" x={cx - 40} y={cy - 12}>
                    {feed.label.split(' ')[0]} ${feed.priceUsd.toFixed(4)}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Feed Publisher</th>
                  <th>Account</th>
                  <th className="num">Quote (USD)</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.oracle.feeds.map((feed) => (
                  <tr key={feed.publisher}>
                    <td>{feed.label}</td>
                    <td className="hash-cell">{feed.publisher.slice(0, 8)}…{feed.publisher.slice(-6)}</td>
                    <td className="num">${feed.priceUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <section className="panel" aria-label="Soroban VM Attack Lab">
          <div className="panel-header">
            <h2 className="panel-title">Soroban VM Attack Lab</h2>
            <span className="status-pill warn">LIVE RPC REVERT</span>
          </div>
          <div className="panel-body">
            <div className="topbar-actions">
              <button type="button" className="btn btn-danger" disabled={Boolean(attackBusy)} onClick={() => runScenario('spread_poison')}>
                {attackBusy === 'spread_poison' ? 'Simulating…' : 'Spread Poison (>150 bps)'}
              </button>
              <button type="button" className="btn" disabled={Boolean(attackBusy)} onClick={() => runScenario('stale_feed')}>
                {attackBusy === 'stale_feed' ? 'Simulating…' : 'Stale Feed TTL'}
              </button>
              <button type="button" className="btn" disabled={Boolean(attackBusy)} onClick={() => runScenario('ltv_breach')}>
                {attackBusy === 'ltv_breach' ? 'Simulating…' : 'LTV Breach (>85%)'}
              </button>
            </div>
            {attackErr && <div className="status-pill danger">{attackErr}</div>}
            {attackResult && (
              <div className="decision-card">
                <div className="mono">
                  {attackResult.rejected ? 'REVERTED ON-CHAIN' : 'ACCEPTED'} · {attackResult.contractErrorName} (code {attackResult.contractErrorCode ?? 'n/a'})
                </div>
                <p className="workflow-desc">{attackResult.summary}</p>
                <div className="hash-cell">{attackResult.rawError}</div>
              </div>
            )}
          </div>
        </section>

        <section className="panel" aria-label="AI Treasury Risk Brief">
          <div className="panel-header">
            <h2 className="panel-title">Treasury Risk Brief</h2>
            <button type="button" className="btn" disabled={briefBusy} onClick={runBrief}>
              {briefBusy ? 'Analyzing…' : 'Generate Brief'}
            </button>
          </div>
          <div className="panel-body">
            {briefErr && <div className="status-pill warn">{briefErr}</div>}
            {brief ? (
              <div className="decision-card">
                <div className="mono">[{brief.stance}] {brief.headline} · {brief.confidence}</div>
                <ul>
                  {brief.bullets.map((b, i) => <li key={i}>{b}</li>)}
                </ul>
                <div className="workflow-desc">Action: {brief.recommendedAction}</div>
              </div>
            ) : (
              <p className="workflow-desc">
                Evaluates current ledger #{snapshot.latestLedger} liquidity, utilization, and OracleGuard spread via Null AI Gateway.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
