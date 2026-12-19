#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, symbol_short, token,
    Address, Env, Symbol, Vec,
};

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GuardedPrice {
    pub median_e7: i128,
    pub min_e7: i128,
    pub max_e7: i128,
    pub spread_bps: u32,
    pub oldest_ts: u64,
    pub feed_count: u32,
}

#[contractclient(name = "OracleGuardClient")]
pub trait OracleGuardInterface {
    fn get_guarded_price(env: Env, asset: Symbol) -> GuardedPrice;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum MarketError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    InvalidTerm = 4,
    LtvExceeded = 5,
    InsufficientLiquidity = 6,
    PositionNotFound = 7,
    PositionClosed = 8,
    UnauthorizedBorrower = 9,
    PositionHealthy = 10,
    InsufficientShares = 11,
    InvalidConfig = 12,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MarketConfig {
    pub admin: Address,
    pub oracle_guard: Address,
    pub collateral_token: Address,
    pub quote_token: Address,
    pub max_ltv_bps: u32,
    pub liq_threshold_bps: u32,
    pub liq_bonus_bps: u32,
    pub protocol_fee_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PoolState {
    pub total_supplied: i128,
    pub total_borrowed: i128,
    pub total_shares: i128,
    pub total_fees_earned: i128,
    pub active_positions: u64,
    pub total_positions: u64,
    pub max_ltv_bps: u32,
    pub liq_threshold_bps: u32,
    pub liq_bonus_bps: u32,
    pub protocol_fee_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RepoPosition {
    pub id: u64,
    pub borrower: Address,
    pub vault_memo_id: u64,
    pub collateral_tbill: i128,
    pub principal_usdc: i128,
    pub accrued_interest_usdc: i128,
    pub apr_bps: u32,
    pub term_days: u32,
    pub opened_at: u64,
    pub maturity_at: u64,
    pub entry_nav_e7: i128,
    pub status: u32, // 0 = Active, 1 = Repaid, 2 = Liquidated
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PositionHealth {
    pub position_id: u64,
    pub collateral_value_usdc: i128,
    pub total_debt_usdc: i128,
    pub current_ltv_bps: u32,
    pub health_factor_bps: u32,
    pub is_liquidatable: bool,
    pub oracle_median_e7: i128,
    pub oracle_spread_bps: u32,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    Pool,
    LpShares(Address),
    Position(u64),
}

const SCALE_E7: i128 = 10_000_000;
const BPS_DENOM: i128 = 10_000;
const SECONDS_PER_DAY: u64 = 86_400;
const SECONDS_PER_YEAR: i128 = 365 * 86_400;

fn read_cfg(env: &Env) -> Result<MarketConfig, MarketError> {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(MarketError::NotInitialized)
}

fn read_pool(env: &Env) -> Result<PoolState, MarketError> {
    env.storage()
        .instance()
        .get(&DataKey::Pool)
        .ok_or(MarketError::NotInitialized)
}

fn apr_for_term(term_days: u32) -> Result<u32, MarketError> {
    match term_days {
        7 => Ok(580),  // 5.80% APR
        14 => Ok(620), // 6.20% APR
        30 => Ok(680), // 6.80% APR
        _ => Err(MarketError::InvalidTerm),
    }
}

fn compute_interest_and_fee(
    principal: i128,
    apr_bps: u32,
    protocol_fee_bps: u32,
    opened_at: u64,
    now: u64,
) -> (i128, i128) {
    let raw_elapsed = if now > opened_at { now - opened_at } else { 0 };
    // Minimum 1-day interest floor guarantees verifiable LP yield accrual during instant settlement
    let billed_secs = raw_elapsed.max(SECONDS_PER_DAY) as i128;
    let interest = (principal * (apr_bps as i128) * billed_secs) / (BPS_DENOM * SECONDS_PER_YEAR);
    let min_interest = interest.max(1);
    let fee = ((principal * (protocol_fee_bps as i128)) / BPS_DENOM).max(1);
    (min_interest, fee)
}

#[contract]
pub struct RepoMarket;

#[contractimpl]
impl RepoMarket {
    #[allow(clippy::too_many_arguments)]
    pub fn initialize(
        env: Env,
        admin: Address,
        oracle_guard: Address,
        collateral_token: Address,
        quote_token: Address,
        max_ltv_bps: u32,
        liq_threshold_bps: u32,
        liq_bonus_bps: u32,
        protocol_fee_bps: u32,
    ) -> Result<(), MarketError> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(MarketError::AlreadyInitialized);
        }
        if max_ltv_bps == 0 || liq_threshold_bps <= max_ltv_bps || liq_threshold_bps >= 10_000 {
            return Err(MarketError::InvalidConfig);
        }
        admin.require_auth();

        let cfg = MarketConfig {
            admin,
            oracle_guard,
            collateral_token,
            quote_token,
            max_ltv_bps,
            liq_threshold_bps,
            liq_bonus_bps,
            protocol_fee_bps,
        };
        let pool = PoolState {
            total_supplied: 0,
            total_borrowed: 0,
            total_shares: 0,
            total_fees_earned: 0,
            active_positions: 0,
            total_positions: 0,
            max_ltv_bps,
            liq_threshold_bps,
            liq_bonus_bps,
            protocol_fee_bps,
        };
        env.storage().instance().set(&DataKey::Config, &cfg);
        env.storage().instance().set(&DataKey::Pool, &pool);
        Ok(())
    }

    pub fn supply_usdc(env: Env, lender: Address, amount: i128) -> Result<i128, MarketError> {
        if amount <= 0 {
            return Err(MarketError::InvalidAmount);
        }
        let cfg = read_cfg(&env)?;
        let mut pool = read_pool(&env)?;
        lender.require_auth();

        let shares_minted = if pool.total_shares == 0 || pool.total_supplied == 0 {
            amount
        } else {
            (amount * pool.total_shares) / pool.total_supplied
        };
        if shares_minted <= 0 {
            return Err(MarketError::InvalidAmount);
        }

        let usdc = token::Client::new(&env, &cfg.quote_token);
        usdc.transfer(&lender, &env.current_contract_address(), &amount);

        let cur_shares: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::LpShares(lender.clone()))
            .unwrap_or(0);
        env.storage()
            .persistent()
            .set(&DataKey::LpShares(lender), &(cur_shares + shares_minted));

        pool.total_supplied += amount;
        pool.total_shares += shares_minted;
        env.storage().instance().set(&DataKey::Pool, &pool);
        Ok(shares_minted)
    }

    pub fn withdraw_usdc(env: Env, lender: Address, shares: i128) -> Result<i128, MarketError> {
        if shares <= 0 {
            return Err(MarketError::InvalidAmount);
        }
        let cfg = read_cfg(&env)?;
        let mut pool = read_pool(&env)?;
        lender.require_auth();

        let cur_shares: i128 = env
            .storage()
            .persistent()
            .get(&DataKey::LpShares(lender.clone()))
            .unwrap_or(0);
        if cur_shares < shares || pool.total_shares <= 0 {
            return Err(MarketError::InsufficientShares);
        }

        let amount_out = (shares * pool.total_supplied) / pool.total_shares;
        let available = pool.total_supplied - pool.total_borrowed;
        if amount_out > available {
            return Err(MarketError::InsufficientLiquidity);
        }

        env.storage()
            .persistent()
            .set(&DataKey::LpShares(lender.clone()), &(cur_shares - shares));
        pool.total_supplied -= amount_out;
        pool.total_shares -= shares;
        env.storage().instance().set(&DataKey::Pool, &pool);

        let usdc = token::Client::new(&env, &cfg.quote_token);
        usdc.transfer(&env.current_contract_address(), &lender, &amount_out);
        Ok(amount_out)
    }

    pub fn open_repo(
        env: Env,
        borrower: Address,
        vault_memo_id: u64,
        collateral_tbill: i128,
        borrow_usdc: i128,
        term_days: u32,
    ) -> Result<u64, MarketError> {
        if collateral_tbill <= 0 || borrow_usdc <= 0 {
            return Err(MarketError::InvalidAmount);
        }
        let apr_bps = apr_for_term(term_days)?;
        let cfg = read_cfg(&env)?;
        let mut pool = read_pool(&env)?;
        borrower.require_auth();

        // Cross-contract check: reverts atomically on OracleStale or OracleSpreadBreach
        let oracle = OracleGuardClient::new(&env, &cfg.oracle_guard);
        let guarded = oracle.get_guarded_price(&symbol_short!("TBILL"));

        let collateral_value_usdc = (collateral_tbill * guarded.median_e7) / SCALE_E7;
        let max_borrow = (collateral_value_usdc * (cfg.max_ltv_bps as i128)) / BPS_DENOM;
        if borrow_usdc > max_borrow {
            return Err(MarketError::LtvExceeded);
        }

        let available = pool.total_supplied - pool.total_borrowed;
        if borrow_usdc > available {
            return Err(MarketError::InsufficientLiquidity);
        }

        let tbill = token::Client::new(&env, &cfg.collateral_token);
        tbill.transfer(&borrower, &env.current_contract_address(), &collateral_tbill);

        let usdc = token::Client::new(&env, &cfg.quote_token);
        usdc.transfer(&env.current_contract_address(), &borrower, &borrow_usdc);

        let now = env.ledger().timestamp();
        let next_id = pool.total_positions + 1;
        let pos = RepoPosition {
            id: next_id,
            borrower,
            vault_memo_id,
            collateral_tbill,
            principal_usdc: borrow_usdc,
            accrued_interest_usdc: 0,
            apr_bps,
            term_days,
            opened_at: now,
            maturity_at: now + (term_days as u64) * SECONDS_PER_DAY,
            entry_nav_e7: guarded.median_e7,
            status: 0,
        };

        env.storage()
            .persistent()
            .set(&DataKey::Position(next_id), &pos);
        pool.total_positions = next_id;
        pool.active_positions += 1;
        pool.total_borrowed += borrow_usdc;
        env.storage().instance().set(&DataKey::Pool, &pool);

        Ok(next_id)
    }

    pub fn repay_repo(env: Env, borrower: Address, position_id: u64) -> Result<i128, MarketError> {
        let cfg = read_cfg(&env)?;
        let mut pool = read_pool(&env)?;
        let mut pos: RepoPosition = env
            .storage()
            .persistent()
            .get(&DataKey::Position(position_id))
            .ok_or(MarketError::PositionNotFound)?;

        if pos.status != 0 {
            return Err(MarketError::PositionClosed);
        }
        if pos.borrower != borrower {
            return Err(MarketError::UnauthorizedBorrower);
        }
        borrower.require_auth();

        let now = env.ledger().timestamp();
        let (interest, fee) = compute_interest_and_fee(
            pos.principal_usdc,
            pos.apr_bps,
            cfg.protocol_fee_bps,
            pos.opened_at,
            now,
        );
        let total_repay = pos.principal_usdc + interest + fee;

        let usdc = token::Client::new(&env, &cfg.quote_token);
        usdc.transfer(&borrower, &env.current_contract_address(), &total_repay);

        let tbill = token::Client::new(&env, &cfg.collateral_token);
        tbill.transfer(&env.current_contract_address(), &borrower, &pos.collateral_tbill);

        pos.accrued_interest_usdc = interest + fee;
        pos.status = 1;
        env.storage()
            .persistent()
            .set(&DataKey::Position(position_id), &pos);

        pool.total_borrowed -= pos.principal_usdc;
        pool.total_supplied += interest + fee;
        pool.total_fees_earned += interest + fee;
        pool.active_positions -= 1;
        env.storage().instance().set(&DataKey::Pool, &pool);

        Ok(total_repay)
    }

    pub fn liquidate_position(
        env: Env,
        liquidator: Address,
        position_id: u64,
    ) -> Result<i128, MarketError> {
        let cfg = read_cfg(&env)?;
        let mut pool = read_pool(&env)?;
        let mut pos: RepoPosition = env
            .storage()
            .persistent()
            .get(&DataKey::Position(position_id))
            .ok_or(MarketError::PositionNotFound)?;

        if pos.status != 0 {
            return Err(MarketError::PositionClosed);
        }
        liquidator.require_auth();

        let oracle = OracleGuardClient::new(&env, &cfg.oracle_guard);
        let guarded = oracle.get_guarded_price(&symbol_short!("TBILL"));
        let now = env.ledger().timestamp();

        let (interest, fee) = compute_interest_and_fee(
            pos.principal_usdc,
            pos.apr_bps,
            cfg.protocol_fee_bps,
            pos.opened_at,
            now,
        );
        let total_debt = pos.principal_usdc + interest + fee;
        let collateral_value_usdc = (pos.collateral_tbill * guarded.median_e7) / SCALE_E7;

        let breached_ltv =
            (total_debt * BPS_DENOM) > (collateral_value_usdc * (cfg.liq_threshold_bps as i128));
        let matured = now > pos.maturity_at;
        if !breached_ltv && !matured {
            return Err(MarketError::PositionHealthy);
        }

        // Liquidator repays principal + interest + fee; claims equivalent collateral + bonus
        let usdc = token::Client::new(&env, &cfg.quote_token);
        usdc.transfer(&liquidator, &env.current_contract_address(), &total_debt);

        let seize_value_usdc = (total_debt * (BPS_DENOM + (cfg.liq_bonus_bps as i128))) / BPS_DENOM;
        let raw_seize_tbill = (seize_value_usdc * SCALE_E7) / guarded.median_e7;
        let seize_tbill = raw_seize_tbill.min(pos.collateral_tbill);
        let refund_tbill = pos.collateral_tbill - seize_tbill;

        let tbill = token::Client::new(&env, &cfg.collateral_token);
        tbill.transfer(&env.current_contract_address(), &liquidator, &seize_tbill);
        if refund_tbill > 0 {
            tbill.transfer(&env.current_contract_address(), &pos.borrower, &refund_tbill);
        }

        pos.accrued_interest_usdc = interest + fee;
        pos.status = 2;
        env.storage()
            .persistent()
            .set(&DataKey::Position(position_id), &pos);

        pool.total_borrowed -= pos.principal_usdc;
        pool.total_supplied += interest + fee;
        pool.total_fees_earned += interest + fee;
        pool.active_positions -= 1;
        env.storage().instance().set(&DataKey::Pool, &pool);

        Ok(seize_tbill)
    }

    pub fn get_pool_state(env: Env) -> Result<PoolState, MarketError> {
        read_pool(&env)
    }

    pub fn get_lp_shares(env: Env, lender: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::LpShares(lender))
            .unwrap_or(0)
    }

    pub fn get_position(env: Env, position_id: u64) -> Result<RepoPosition, MarketError> {
        env.storage()
            .persistent()
            .get(&DataKey::Position(position_id))
            .ok_or(MarketError::PositionNotFound)
    }

    pub fn get_health_factor(env: Env, position_id: u64) -> Result<PositionHealth, MarketError> {
        let cfg = read_cfg(&env)?;
        let pos: RepoPosition = env
            .storage()
            .persistent()
            .get(&DataKey::Position(position_id))
            .ok_or(MarketError::PositionNotFound)?;

        let oracle = OracleGuardClient::new(&env, &cfg.oracle_guard);
        let guarded = oracle.get_guarded_price(&symbol_short!("TBILL"));
        let now = env.ledger().timestamp();
        let (interest, fee) = compute_interest_and_fee(
            pos.principal_usdc,
            pos.apr_bps,
            cfg.protocol_fee_bps,
            pos.opened_at,
            now,
        );
        let total_debt_usdc = if pos.status == 0 {
            pos.principal_usdc + interest + fee
        } else {
            0
        };
        let collateral_value_usdc = (pos.collateral_tbill * guarded.median_e7) / SCALE_E7;
        let current_ltv_bps = if collateral_value_usdc > 0 && pos.status == 0 {
            ((total_debt_usdc * BPS_DENOM) / collateral_value_usdc) as u32
        } else {
            0
        };
        let health_factor_bps = if total_debt_usdc > 0 {
            ((collateral_value_usdc * (cfg.liq_threshold_bps as i128)) / total_debt_usdc) as u32
        } else {
            10_000
        };
        let is_liquidatable = pos.status == 0 && (health_factor_bps < 10_000 || now > pos.maturity_at);

        Ok(PositionHealth {
            position_id,
            collateral_value_usdc,
            total_debt_usdc,
            current_ltv_bps,
            health_factor_bps,
            is_liquidatable,
            oracle_median_e7: guarded.median_e7,
            oracle_spread_bps: guarded.spread_bps,
        })
    }

    pub fn list_positions(env: Env, start: u64, limit: u64) -> Vec<RepoPosition> {
        let pool = match read_pool(&env) {
            Ok(p) => p,
            Err(_) => return Vec::new(&env),
        };
        let mut out = Vec::new(&env);
        let mut idx = if start == 0 { 1 } else { start };
        let cap = limit.min(25);
        while idx <= pool.total_positions && (out.len() as u64) < cap {
            if let Some(pos) = env
                .storage()
                .persistent()
                .get::<DataKey, RepoPosition>(&DataKey::Position(idx))
            {
                out.push_back(pos);
            }
            idx += 1;
        }
        out
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use oracle_guard::{OracleGuard, OracleGuardClient as OGSetupClient};
    use soroban_sdk::{
        symbol_short,
        testutils::{Address as _, Ledger},
        vec, String,
    };
    use testnet_token::{TestnetToken, TestnetTokenClient};

    struct Fixture<'a> {
        env: Env,
        tbill: TestnetTokenClient<'a>,
        tusdc: TestnetTokenClient<'a>,
        guard: OGSetupClient<'a>,
        market: RepoMarketClient<'a>,
        f1: Address,
        f2: Address,
        f3: Address,
        lender: Address,
        borrower: Address,
        liquidator: Address,
    }

    fn setup<'a>() -> Fixture<'a> {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_760_000_000);

        let admin = Address::generate(&env);
        let f1 = Address::generate(&env);
        let f2 = Address::generate(&env);
        let f3 = Address::generate(&env);
        let lender = Address::generate(&env);
        let borrower = Address::generate(&env);
        let liquidator = Address::generate(&env);

        let tbill_id = env.register(TestnetToken, ());
        let tusdc_id = env.register(TestnetToken, ());
        let guard_id = env.register(OracleGuard, ());
        let market_id = env.register(RepoMarket, ());

        let tbill = TestnetTokenClient::new(&env, &tbill_id);
        let tusdc = TestnetTokenClient::new(&env, &tusdc_id);
        let guard = OGSetupClient::new(&env, &guard_id);
        let market = RepoMarketClient::new(&env, &market_id);

        tbill.initialize(
            &admin,
            &7,
            &String::from_str(&env, "Testnet Treasury Bill"),
            &String::from_str(&env, "tTBILL"),
        );
        tusdc.initialize(
            &admin,
            &7,
            &String::from_str(&env, "Testnet USD Coin"),
            &String::from_str(&env, "tUSDC"),
        );
        guard.initialize(
            &admin,
            &vec![&env, f1.clone(), f2.clone(), f3.clone()],
            &3600,
            &200,
        );
        let sym = symbol_short!("TBILL");
        guard.submit_quote(&f1, &sym, &100_4200000);
        guard.submit_quote(&f2, &sym, &100_4500000);
        guard.submit_quote(&f3, &sym, &100_4800000);

        market.initialize(
            &admin,
            &guard_id,
            &tbill_id,
            &tusdc_id,
            &9200, // 92% max LTV
            &9500, // 95% liq threshold
            &200,  // 2% bonus
            &15,   // 0.15% protocol fee
        );

        tusdc.mint(&lender, &50_000_0000000);
        tusdc.mint(&borrower, &5_000_0000000);
        tusdc.mint(&liquidator, &50_000_0000000);
        tbill.mint(&borrower, &500_0000000);

        Fixture {
            env,
            tbill,
            tusdc,
            guard,
            market,
            f1,
            f2,
            f3,
            lender,
            borrower,
            liquidator,
        }
    }

    #[test]
    fn test_full_repo_lifecycle_with_lp_yield() {
        let fx = setup();
        fx.market.supply_usdc(&fx.lender, &25_000_0000000);

        let pos_id = fx
            .market
            .open_repo(&fx.borrower, &4001, &100_0000000, &8_500_0000000, &14);
        assert_eq!(pos_id, 1);

        let pool = fx.market.get_pool_state();
        assert_eq!(pool.total_borrowed, 8_500_0000000);
        assert_eq!(pool.active_positions, 1);

        let hf = fx.market.get_health_factor(&1);
        assert!(!hf.is_liquidatable);
        assert!(hf.health_factor_bps > 10_000);

        // Repay after 3 days
        fx.env.ledger().set_timestamp(1_760_000_000 + 3 * 86_400);
        let repaid = fx.market.repay_repo(&fx.borrower, &1);
        assert!(repaid > 8_500_0000000);

        let withdrawn = fx.market.withdraw_usdc(&fx.lender, &25_000_0000000);
        assert!(withdrawn > 25_000_0000000);
    }

    #[test]
    fn test_oracle_spread_breach_blocks_borrow() {
        let fx = setup();
        fx.market.supply_usdc(&fx.lender, &25_000_0000000);

        // Poison feed 3 with +500 bps outlier
        fx.guard
            .submit_quote(&fx.f3, &symbol_short!("TBILL"), &105_5000000);

        let res =
            fx.market
                .try_open_repo(&fx.borrower, &4002, &100_0000000, &8_000_0000000, &7);
        assert!(res.is_err());
    }

    #[test]
    fn test_ltv_exceeded_rejected() {
        let fx = setup();
        fx.market.supply_usdc(&fx.lender, &25_000_0000000);

        // 100 tTBILL * $100.45 = $10,045 collateral; 92% max LTV = $9,241.40; 9,500 must fail
        let res =
            fx.market
                .try_open_repo(&fx.borrower, &4003, &100_0000000, &9_500_0000000, &7);
        assert_eq!(res, Err(Ok(MarketError::LtvExceeded)));
    }

    #[test]
    fn test_healthy_liquidation_rejected_and_price_drop_liquidated() {
        let fx = setup();
        fx.market.supply_usdc(&fx.lender, &25_000_0000000);

        let pos_id = fx
            .market
            .open_repo(&fx.borrower, &4004, &100_0000000, &9_000_0000000, &7);

        let early = fx.market.try_liquidate_position(&fx.liquidator, &pos_id);
        assert_eq!(early, Err(Ok(MarketError::PositionHealthy)));

        // NAV drops to $92.00 (8,740 threshold < 9,017 debt)
        let sym = symbol_short!("TBILL");
        fx.guard.submit_quote(&fx.f1, &sym, &91_9500000);
        fx.guard.submit_quote(&fx.f2, &sym, &92_0000000);
        fx.guard.submit_quote(&fx.f3, &sym, &92_0500000);

        let seized = fx.market.liquidate_position(&fx.liquidator, &pos_id);
        assert!(seized > 0);
        assert_eq!(fx.market.get_position(&pos_id).status, 2);
    }
}
