import type { MarketSnapshot } from '../../shared/types';

interface Props {
  snapshot: MarketSnapshot;
}

export function ProofTab({ snapshot }: Props) {
  const { contracts, proofTransactions } = snapshot.manifest;
  const rows = [
    ['tTBILL Token', contracts.tbillToken],
    ['tUSDC Token', contracts.tusdcToken],
    ['OracleGuard', contracts.oracleGuard],
    ['RepoMarket', contracts.repoMarket],
  ];

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <section className="panel" aria-label="Deployed Stellar Testnet Contracts">
        <h2 style={{ margin: '0 0 10px', fontSize: '15px' }}>Deployed Soroban Contracts (Stellar Testnet · Protocol {snapshot.protocolVersion})</h2>
        <div style={{ display: 'grid', gap: '8px' }}>
          {rows.map(([name, id]) => (
            <div key={name} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', padding: '8px 10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600 }}>{name}</span>
              <a
                href={`https://stellar.expert/explorer/testnet/contract/${id}`}
                target="_blank"
                rel="noreferrer"
                className="mono"
                style={{ fontSize: '12px', color: 'var(--accent-primary)', wordBreak: 'break-all' }}
              >
                {id}
              </a>
            </div>
          ))}
        </div>
      </section>

      <section className="panel" aria-label="Confirmed Proof Transactions">
        <h2 style={{ margin: '0 0 10px', fontSize: '15px' }}>Confirmed On-Chain Proof Transactions ({proofTransactions.length})</h2>
        <div style={{ display: 'grid', gap: '6px' }}>
          {proofTransactions.map((tx) => (
            <div key={tx.txHash} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', padding: '6px 10px', background: 'var(--surface-recessed)', border: '1px solid var(--border-hairline)', borderRadius: '4px', fontSize: '12px' }}>
              <span className="mono">{tx.label}</span>
              <a
                href={tx.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="mono"
                style={{ color: 'var(--accent-primary)' }}
              >
                {tx.txHash.slice(0, 12)}…{tx.txHash.slice(-8)} ↗
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
