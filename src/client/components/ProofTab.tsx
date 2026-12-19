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
    <div className="desk-split">
      <section className="panel" aria-label="Deployed Stellar Testnet Contracts">
        <div className="panel-header">
          <h2 className="panel-title">Deployed Soroban Contracts (Protocol {snapshot.protocolVersion})</h2>
          <span className="status-pill ok">TESTNET VERIFIED</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Contract</th>
                <th>Contract ID</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, id]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="hash-cell">
                    <a href={`https://stellar.expert/explorer/testnet/contract/${id}`} target="_blank" rel="noreferrer">
                      {id} ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-label="Confirmed Proof Transactions">
        <div className="panel-header">
          <h2 className="panel-title">Confirmed Proof Transactions ({proofTransactions.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Tx Hash</th>
              </tr>
            </thead>
            <tbody>
              {proofTransactions.map((tx) => (
                <tr key={tx.txHash}>
                  <td className="mono">{tx.label}</td>
                  <td className="hash-cell">
                    <a href={tx.explorerUrl} target="_blank" rel="noreferrer">
                      {tx.txHash.slice(0, 14)}…{tx.txHash.slice(-8)} ↗
                    </a>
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
