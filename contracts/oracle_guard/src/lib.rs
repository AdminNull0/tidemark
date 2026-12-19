#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, Address, Env, Symbol, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum GuardError {
    AlreadyInitialized = 1,
    OracleSpreadBreach = 2,
    OracleStale = 3,
    UnauthorizedPublisher = 4,
    InsufficientFeeds = 5,
    InvalidPrice = 6,
    InvalidConfig = 7,
    NotInitialized = 8,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GuardConfig {
    pub admin: Address,
    pub max_age_secs: u64,
    pub max_spread_bps: u32,
    pub feeds: Vec<Address>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct QuoteRecord {
    pub price_e7: i128,
    pub updated_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FeedSnapshot {
    pub publisher: Address,
    pub price_e7: i128,
    pub updated_at: u64,
}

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

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    Quote(Symbol, Address),
}

fn read_config(env: &Env) -> Result<GuardConfig, GuardError> {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(GuardError::NotInitialized)
}

#[contract]
pub struct OracleGuard;

#[contractimpl]
impl OracleGuard {
    pub fn initialize(
        env: Env,
        admin: Address,
        feeds: Vec<Address>,
        max_age_secs: u64,
        max_spread_bps: u32,
    ) -> Result<(), GuardError> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(GuardError::AlreadyInitialized);
        }
        if feeds.len() < 3 || max_age_secs == 0 || max_spread_bps == 0 {
            return Err(GuardError::InvalidConfig);
        }
        admin.require_auth();
        let cfg = GuardConfig {
            admin,
            max_age_secs,
            max_spread_bps,
            feeds,
        };
        env.storage().instance().set(&DataKey::Config, &cfg);
        Ok(())
    }

    pub fn update_bounds(
        env: Env,
        max_age_secs: u64,
        max_spread_bps: u32,
    ) -> Result<(), GuardError> {
        let mut cfg = read_config(&env)?;
        cfg.admin.require_auth();
        if max_age_secs == 0 || max_spread_bps == 0 {
            return Err(GuardError::InvalidConfig);
        }
        cfg.max_age_secs = max_age_secs;
        cfg.max_spread_bps = max_spread_bps;
        env.storage().instance().set(&DataKey::Config, &cfg);
        Ok(())
    }

    pub fn submit_quote(
        env: Env,
        publisher: Address,
        asset: Symbol,
        price_e7: i128,
    ) -> Result<(), GuardError> {
        if price_e7 <= 0 {
            return Err(GuardError::InvalidPrice);
        }
        let cfg = read_config(&env)?;
        publisher.require_auth();

        let mut authorized = false;
        for f in cfg.feeds.iter() {
            if f == publisher {
                authorized = true;
                break;
            }
        }
        if !authorized {
            return Err(GuardError::UnauthorizedPublisher);
        }

        let rec = QuoteRecord {
            price_e7,
            updated_at: env.ledger().timestamp(),
        };
        env.storage()
            .persistent()
            .set(&DataKey::Quote(asset, publisher), &rec);
        Ok(())
    }

    pub fn get_guarded_price(env: Env, asset: Symbol) -> Result<GuardedPrice, GuardError> {
        let cfg = read_config(&env)?;
        let now = env.ledger().timestamp();
        let mut prices: Vec<i128> = Vec::new(&env);
        let mut oldest_ts: u64 = u64::MAX;

        for publisher in cfg.feeds.iter() {
            let rec: QuoteRecord = env
                .storage()
                .persistent()
                .get(&DataKey::Quote(asset.clone(), publisher))
                .ok_or(GuardError::InsufficientFeeds)?;
            if now < rec.updated_at || (now - rec.updated_at) > cfg.max_age_secs {
                return Err(GuardError::OracleStale);
            }
            if rec.updated_at < oldest_ts {
                oldest_ts = rec.updated_at;
            }
            prices.push_back(rec.price_e7);
        }

        let n = prices.len();
        if n < 3 {
            return Err(GuardError::InsufficientFeeds);
        }

        // Insertion sort over small feed set (n = 3..7)
        let mut arr: [i128; 16] = [0; 16];
        let count = n.min(16) as usize;
        for i in 0..count {
            arr[i] = prices.get(i as u32).unwrap();
        }
        for i in 1..count {
            let key = arr[i];
            let mut j = i;
            while j > 0 && arr[j - 1] > key {
                arr[j] = arr[j - 1];
                j -= 1;
            }
            arr[j] = key;
        }

        let min_e7 = arr[0];
        let max_e7 = arr[count - 1];
        let median_e7 = arr[count / 2];
        if median_e7 <= 0 {
            return Err(GuardError::InvalidPrice);
        }

        let spread_i128 = ((max_e7 - min_e7) * 10_000) / median_e7;
        let spread_bps = spread_i128 as u32;
        if spread_bps > cfg.max_spread_bps {
            return Err(GuardError::OracleSpreadBreach);
        }

        Ok(GuardedPrice {
            median_e7,
            min_e7,
            max_e7,
            spread_bps,
            oldest_ts,
            feed_count: count as u32,
        })
    }

    pub fn get_feeds(env: Env, asset: Symbol) -> Result<Vec<FeedSnapshot>, GuardError> {
        let cfg = read_config(&env)?;
        let mut out = Vec::new(&env);
        for publisher in cfg.feeds.iter() {
            if let Some(rec) = env
                .storage()
                .persistent()
                .get::<DataKey, QuoteRecord>(&DataKey::Quote(asset.clone(), publisher.clone()))
            {
                out.push_back(FeedSnapshot {
                    publisher,
                    price_e7: rec.price_e7,
                    updated_at: rec.updated_at,
                });
            }
        }
        Ok(out)
    }

    pub fn get_config(env: Env) -> Result<GuardConfig, GuardError> {
        read_config(&env)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{
        symbol_short,
        testutils::{Address as _, Ledger},
        vec,
    };

    fn setup() -> (Env, OracleGuardClient<'static>, Address, Address, Address, Address) {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_760_000_000);
        let id = env.register(OracleGuard, ());
        let client = OracleGuardClient::new(&env, &id);
        let admin = Address::generate(&env);
        let f1 = Address::generate(&env);
        let f2 = Address::generate(&env);
        let f3 = Address::generate(&env);
        client.initialize(&admin, &vec![&env, f1.clone(), f2.clone(), f3.clone()], &3600, &200);
        (env, client, admin, f1, f2, f3)
    }

    #[test]
    fn test_median_and_spread_guard() {
        let (env, client, _admin, f1, f2, f3) = setup();
        let sym = symbol_short!("TBILL");
        client.submit_quote(&f1, &sym, &100_4000000);
        client.submit_quote(&f2, &sym, &100_4500000);
        client.submit_quote(&f3, &sym, &100_5000000);

        let gp = client.get_guarded_price(&sym);
        assert_eq!(gp.median_e7, 100_4500000);
        assert_eq!(gp.min_e7, 100_4000000);
        assert_eq!(gp.max_e7, 100_5000000);
        assert_eq!(gp.spread_bps, 9);
        assert_eq!(gp.feed_count, 3);

        // Outlier poisoning (+500 bps) triggers OracleSpreadBreach (#2)
        client.submit_quote(&f3, &sym, &105_5000000);
        let err = client.try_get_guarded_price(&sym);
        assert_eq!(err, Err(Ok(GuardError::OracleSpreadBreach)));

        // Advance time past 3600s max_age triggers OracleStale (#3)
        client.submit_quote(&f3, &sym, &100_4800000);
        env.ledger().set_timestamp(1_760_004_000);
        let stale_err = client.try_get_guarded_price(&sym);
        assert_eq!(stale_err, Err(Ok(GuardError::OracleStale)));
    }

    #[test]
    fn test_unauthorized_publisher_rejected() {
        let (env, client, _admin, _f1, _f2, _f3) = setup();
        let attacker = Address::generate(&env);
        let res = client.try_submit_quote(&attacker, &symbol_short!("TBILL"), &100_0000000);
        assert_eq!(res, Err(Ok(GuardError::UnauthorizedPublisher)));
    }
}
