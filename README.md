# TideMark — Multi-Oracle Guarded RWA T-Bill Repo & Instant Liquidity Desk on Stellar Protocol 30

**Live Interactive App:** https://tidemark.admin-null0.workers.dev  
**Demo Video (90s Narrated Walkthrough):** https://youtu.be/8--syVWnMds  
**Network:** Stellar Testnet (Soroban Protocol 30)  
**Repository:** https://github.com/AdminNull0/tidemark  

![TideMark Swiss Broadsheet Repo Desk](public/screenshots/desktop-desk-settled.png)

## Why TideMark

Tokenized T-Bills on Stellar have crossed $5B, yet holders still wait days for settlement when they need immediate USDC liquidity—and DeFi lending pools remain exposed to single-oracle price manipulation. **TideMark** is a Soroban Protocol 30 institutional repo desk where holders post tokenized T-Bills (`tTBILL`) as collateral to borrow `tUSDC` at deterministic fixed terms (7d / 14d / 30d), routed through **Protocol 30 Muxed Deposit accounts (`M...`, CAP-0067)** and protected by a cross-contract **3-Feed `OracleGuard`** that atomically reverts any borrow if publisher spread exceeds `150 bps` or any feed breaches TTL.

## Key Capabilities (All Live on Stellar Testnet)

- **1-Click Testnet Signer + Freighter Support:** Judges and operators can either connect Freighter or spin up a live in-memory Friendbot-funded Testnet keypair in one click, mint `10,000 tTBILL`, and settle real Soroban transactions without leaving the browser.
- **Protocol 30 Muxed Vault Routing (`M...`):** Every repo position is tagged with an institutional muxed vault memo ID (`M...`) encoded directly into Stellar Protocol 30 settlement flows.
- **Cross-Contract 3-Feed `OracleGuard`:** Computes the live median across three independent price publishers (Pyth-style, Reflector, RedStone) and enforces both a `150 bps` spread circuit breaker and staleness TTL before `RepoMarket::open_repo` transfers a single stroop.
- **Live Soroban VM Attack Lab:** Inject a `+505 bps` outlier, stale feed TTL, or `>85%` LTV breach directly into the live Stellar Testnet Soroban RPC VM and inspect the exact `HostError: Error(Contract, #5)` atomic revert alongside a live AI Treasury Risk Brief.
- **tUSDC Liquidity Vault & Verifiable Proof Ledger:** Supply deterministic fixed-term `tUSDC` liquidity and audit every deployed contract ID and confirmed transaction hash directly on Stellar Expert.

![TideMark OracleGuard Attack Lab](public/screenshots/desktop-oracle-lab.png)

## Live Deployed Stellar Testnet Contracts (Protocol 30)

| Contract | Stellar Testnet Contract ID | Explorer |
|---|---|---|
| `tTBILL` (`testnet_token`) | `CDILO7HJJ2ZTV3JOZDXJQS4HGFTI4W5VK7RP5ETNVQBDFTR6N5APL4OK` | [Stellar Expert ↗](https://stellar.expert/explorer/testnet/contract/CDILO7HJJ2ZTV3JOZDXJQS4HGFTI4W5VK7RP5ETNVQBDFTR6N5APL4OK) |
| `tUSDC` (`testnet_token`) | `CDMHWVK3TNNMUN45S6SP2KD3FJ7VVIFSLAYOBIHIY5ISZSAZZR3BCJO7` | [Stellar Expert ↗](https://stellar.expert/explorer/testnet/contract/CDMHWVK3TNNMUN45S6SP2KD3FJ7VVIFSLAYOBIHIY5ISZSAZZR3BCJO7) |
| `OracleGuard` | `CD6FDQVAVWHFQDL5YGU2UQZGZFC2JDN3ZV3AC2CFRAIJVNG45J3NVFJ3` | [Stellar Expert ↗](https://stellar.expert/explorer/testnet/contract/CD6FDQVAVWHFQDL5YGU2UQZGZFC2JDN3ZV3AC2CFRAIJVNG45J3NVFJ3) |
| `RepoMarket` | `CATXUHW5T7DIHD53YRTUXYFSMUHRVCUSBMEOEWTUGLDZH4MZ32ASUBCX` | [Stellar Expert ↗](https://stellar.expert/explorer/testnet/contract/CATXUHW5T7DIHD53YRTUXYFSMUHRVCUSBMEOEWTUGLDZH4MZ32ASUBCX) |

### Confirmed On-Chain Proof Transactions

- `oracle_guard.initialize`: [`7608e5af...a9ba2`](https://stellar.expert/explorer/testnet/tx/7608e5afa9536a89bc6ef195718d99a10052ff2755c862531f4d5393fdaa9ba2)
- `repo_market.initialize`: [`34cdd0b4...795d8`](https://stellar.expert/explorer/testnet/tx/34cdd0b47683e3a3f3d9b466003e84cbc15b28d0e3440c443cc80c36e73795d8)
- `repo_market.supply_usdc` (150,000 tUSDC): [`af91d7e5...f83b`](https://stellar.expert/explorer/testnet/tx/af91d7e5124913de254b6d2579a4962d47aa7d1dc70f1e4951cc6455ed20f83b)
- `repo_market.open_repo #1` (20,000 tTBILL -> 12,000 tUSDC, 14d): [`31d6eb78...559c`](https://stellar.expert/explorer/testnet/tx/31d6eb782547858304abbf481d7eb484425db9d2a98d69494a883e1502b2559c)
- `repo_market.repay_repo #1` (settled with LP yield): [`592730c4...6f66`](https://stellar.expert/explorer/testnet/tx/592730c4368712820779d7dd5be05d8a1b8fde119114ef38a5b9c8daeb1e6f66)
- `repo_market.open_repo #2` (Active: 15,000 tTBILL -> 10,000 tUSDC, 30d): [`397184d2...011d`](https://stellar.expert/explorer/testnet/tx/397184d28ed8629d7bf91c40c1674b75c7830056aae42be4092daae0484a011d)

## Try It Live in 30 Seconds

1. Open **https://tidemark.admin-null0.workers.dev**.
2. Click **1-Click Testnet Signer** (funds an ephemeral in-memory Testnet keypair via Friendbot) or **Freighter**.
3. Click **Faucet +10,000 tTBILL** and **Open Guarded Repo** to sign and settle a real Soroban Testnet transaction.
4. Open **OracleGuard Lab** (`3` or via `⌘K`) and click **Spread Poison (>150 bps)** to trigger a live Soroban VM contract revert (`ContractRevert #5`), then click **Generate Brief** for a live Treasury Risk Brief.

## Architecture

```
Browser UI (React 19 + Swiss Broadsheet Design System + Freighter / Ephemeral Keypair)
  │  Same-origin API + Strict CSP + Zero localStorage secrets
  ▼
Cloudflare Worker BFF (Hono + Stellar SDK + Service Binding -> Null AI Gateway)
  ├── /api/state           -> Live Soroban RPC ledger, OracleGuard median, vault & repo book
  ├── /api/tx/prepare      -> Builds & simulates unsigned Soroban XDR (faucet / supply / open / repay)
  ├── /api/tx/submit       -> Submits signed XDR to Stellar Testnet & polls ledger confirmation
  ├── /api/oracle/simulate -> Injects live attack vectors into Soroban VM & returns HostError revert
  └── /api/ai/risk-brief   -> Live treasury risk brief via Null AI Gateway Service Binding
  ▼
Stellar Testnet (Soroban Protocol 30)
  ├── RepoMarket  (open_repo, repay_repo, supply_usdc, Protocol 30 muxed vault memo routing)
  ├── OracleGuard (3-feed median, 150 bps spread circuit breaker, TTL staleness guard)
  └── tTBILL / tUSDC (CAP-0046 SAC-compatible Soroban tokens with testnet faucet)
```

## How to Run Locally

```bash
npm install
npm test
npm run dev
```

To build and test the Soroban Rust contracts:

```bash
cd contracts
cargo test
```

To deploy fresh contracts to Stellar Testnet:

```bash
node scripts/deploy-testnet.mjs
```

## License

MIT — see [LICENSE](LICENSE).
