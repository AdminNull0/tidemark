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

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <section className="panel" aria-label="OracleGuard 3-Feed Quorum">
        <h2 style={{ margin: '0 0 8px', fontSize: '15px' }}>OracleGuard 3-Feed Quorum</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
          {snapshot.oracle.feeds.map((feed) => (
            <div key={feed.publisher} style={{ padding: '10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600 }}>{feed.label}</div>
              <div className="mono tabular-nums" style={{ fontSize: '16px', marginBlock: '4px' }}>${feed.priceUsd.toFixed(4)}</div>
              <div className="mono" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {feed.publisher.slice(0, 8)}…{feed.publisher.slice(-4)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel" aria-label="Live Soroban VM Attack Lab">
        <h2 style={{ margin: '0 0 6px', fontSize: '15px' }}>Soroban VM Attack Lab (Live RPC Revert Proof)</h2>
        <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: '12px' }}>
          Simulate adversarial inputs directly against the deployed Stellar Testnet Soroban VM to verify atomic contract reverts.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            disabled={Boolean(attackBusy)}
            onClick={() => runScenario('spread_poison')}
            style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
          >
            {attackBusy === 'spread_poison' ? 'Simulating…' : 'Test Spread Poison (>150 bps)'}
          </button>
          <button
            type="button"
            disabled={Boolean(attackBusy)}
            onClick={() => runScenario('stale_feed')}
            style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
          >
            {attackBusy === 'stale_feed' ? 'Simulating…' : 'Test Stale Feed TTL'}
          </button>
          <button
            type="button"
            disabled={Boolean(attackBusy)}
            onClick={() => runScenario('ltv_breach')}
            style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
          >
            {attackBusy === 'ltv_breach' ? 'Simulating…' : 'Test LTV Breach (>85%)'}
          </button>
        </div>
        {attackErr && <p style={{ color: 'var(--status-danger)', fontSize: '12px', marginBlockStart: '10px' }}>{attackErr}</p>}
        {attackResult && (
          <div style={{ marginBlockStart: '12px', padding: '12px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
            <div className="mono" style={{ fontSize: '12px', fontWeight: 600, color: attackResult.rejected ? 'var(--accent-primary)' : 'var(--status-danger)' }}>
              {attackResult.rejected ? 'REVERTED ON-CHAIN' : 'ACCEPTED'} · {attackResult.contractErrorName} (code {attackResult.contractErrorCode ?? 'n/a'})
            </div>
            <p style={{ margin: '6px 0 4px', fontSize: '12px' }}>{attackResult.summary}</p>
            <div className="mono" style={{ fontSize: '11px', color: 'var(--text-muted)', wordBreak: 'break-all' }}>{attackResult.rawError}</div>
          </div>
        )}
      </section>

      <section className="panel" aria-label="AI Treasury Risk Brief">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '15px' }}>Live Ledger Risk Brief</h2>
            <p style={{ margin: '2px 0 0', color: 'var(--text-muted)', fontSize: '12px' }}>
              Generated from current Stellar Testnet ledger #{snapshot.latestLedger} via Null AI Gateway.
            </p>
          </div>
          <button
            type="button"
            disabled={briefBusy}
            onClick={runBrief}
            style={{ padding: '8px 12px', minBlockSize: '36px', cursor: 'pointer', background: 'var(--surface-recessed)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}
          >
            {briefBusy ? 'Analyzing…' : 'Generate Risk Brief'}
          </button>
        </div>
        {briefErr && <p style={{ color: 'var(--status-danger)', fontSize: '12px', marginBlockStart: '10px' }}>{briefErr}</p>}
        {brief && (
          <div style={{ marginBlockStart: '12px', padding: '12px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
            <div className="mono" style={{ fontSize: '12px', fontWeight: 600 }}>
              [{brief.stance}] {brief.headline} ({brief.confidence})
            </div>
            <ul style={{ margin: '8px 0', paddingInlineStart: '18px', fontSize: '12px' }}>
              {brief.bullets.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Action: {brief.recommendedAction}</div>
          </div>
        )}
      </section>
    </div>
  );
}
