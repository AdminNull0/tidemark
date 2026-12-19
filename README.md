# TideMark — Guarded RWA T-Bill Repo & Instant Liquidity Desk on Stellar Protocol 30

**Live App:** https://tidemark.admin-null0.workers.dev  
**Network:** Stellar Testnet (Soroban Protocol 30)  
**Repository:** https://github.com/AdminNull0/tidemark  

![TideMark Repo Desk](public/screenshots/desktop-desk.png)

## Why TideMark

Tokenized T-Bills on Stellar have crossed $5B, yet holders still face settlement delays when they need immediate USDC liquidity—and DeFi lending pools remain exposed to single-oracle price manipulation. **TideMark** is a Soroban Protocol 30 institutional repo desk that lets holders post tokenized T-Bills (`tTBILL`) as collateral to borrow `tUSDC` at deterministic fixed terms (7d / 14d / 30d) with **Protocol 30 Muxed Deposit routing (`M...`)** and a cross-contract **3-Feed `OracleGuard`** that atomically reverts any repo if feed spread exceeds `150 bps` or any publisher quote goes stale.

## Live Deployed Stellar Testnet Contracts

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
2. Click **1-Click Testnet Signer** (funds an ephemeral in-memory Testnet keypair via Friendbot) or **Connect Freighter**.
3. Click **Faucet +10,000 tTBILL** and **Open Guarded Repo** to sign and settle a real Soroban Testnet transaction.
4. Open **OracleGuard & Attack Lab** and click **Test Spread Poison (>150 bps)** to trigger a live Soroban VM contract revert (`OracleSpreadBreach`).

![OracleGuard Attack Lab](public/screenshots/desktop-oracle-lab.png)

## How to Run Locally

```bash
npm install
npm test
npm run dev
```

To re-deploy fresh contracts to Stellar Testnet:

```bash
node scripts/deploy-testnet.mjs
```

## License

MIT — see [LICENSE](LICENSE).
