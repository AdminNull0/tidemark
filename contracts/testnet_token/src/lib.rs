#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, Address, Env, String,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TokenError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    InsufficientBalance = 4,
    InsufficientAllowance = 5,
    FaucetCapExceeded = 6,
}

#[contracttype]
#[derive(Clone)]
pub struct TokenMetadata {
    pub admin: Address,
    pub decimal: u32,
    pub name: String,
    pub symbol: String,
}

#[contracttype]
#[derive(Clone)]
pub struct AllowanceValue {
    pub amount: i128,
    pub expiration_ledger: u32,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Meta,
    Balance(Address),
    Allowance(Address, Address),
}

const MAX_FAUCET_DRIP: i128 = 50_000_0000000; // 50,000 tokens (7 decimals)

fn read_meta(env: &Env) -> Result<TokenMetadata, TokenError> {
    env.storage()
        .instance()
        .get(&DataKey::Meta)
        .ok_or(TokenError::NotInitialized)
}

fn read_balance(env: &Env, id: &Address) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::Balance(id.clone()))
        .unwrap_or(0)
}

fn write_balance(env: &Env, id: &Address, amount: i128) {
    env.storage()
        .persistent()
        .set(&DataKey::Balance(id.clone()), &amount);
}

#[contract]
pub struct TestnetToken;

#[contractimpl]
impl TestnetToken {
    pub fn initialize(
        env: Env,
        admin: Address,
        decimal: u32,
        name: String,
        symbol: String,
    ) -> Result<(), TokenError> {
        if env.storage().instance().has(&DataKey::Meta) {
            return Err(TokenError::AlreadyInitialized);
        }
        admin.require_auth();
        let meta = TokenMetadata {
            admin,
            decimal,
            name,
            symbol,
        };
        env.storage().instance().set(&DataKey::Meta, &meta);
        Ok(())
    }

    pub fn mint(env: Env, to: Address, amount: i128) -> Result<(), TokenError> {
        if amount <= 0 {
            return Err(TokenError::InvalidAmount);
        }
        let meta = read_meta(&env)?;
        meta.admin.require_auth();
        let cur = read_balance(&env, &to);
        write_balance(&env, &to, cur + amount);
        Ok(())
    }

    pub fn faucet_drip(env: Env, to: Address, amount: i128) -> Result<(), TokenError> {
        if amount <= 0 {
            return Err(TokenError::InvalidAmount);
        }
        if amount > MAX_FAUCET_DRIP {
            return Err(TokenError::FaucetCapExceeded);
        }
        let _ = read_meta(&env)?;
        to.require_auth();
        let cur = read_balance(&env, &to);
        write_balance(&env, &to, cur + amount);
        Ok(())
    }

    pub fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        let key = DataKey::Allowance(from, spender);
        match env.storage().persistent().get::<DataKey, AllowanceValue>(&key) {
            Some(v) if env.ledger().sequence() <= v.expiration_ledger => v.amount,
            _ => 0,
        }
    }

    pub fn approve(
        env: Env,
        from: Address,
        spender: Address,
        amount: i128,
        expiration_ledger: u32,
    ) -> Result<(), TokenError> {
        if amount < 0 {
            return Err(TokenError::InvalidAmount);
        }
        from.require_auth();
        let key = DataKey::Allowance(from, spender);
        env.storage().persistent().set(
            &key,
            &AllowanceValue {
                amount,
                expiration_ledger,
            },
        );
        Ok(())
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        read_balance(&env, &id)
    }

    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) -> Result<(), TokenError> {
        if amount < 0 {
            return Err(TokenError::InvalidAmount);
        }
        from.require_auth();
        let from_bal = read_balance(&env, &from);
        if from_bal < amount {
            return Err(TokenError::InsufficientBalance);
        }
        write_balance(&env, &from, from_bal - amount);
        let to_bal = read_balance(&env, &to);
        write_balance(&env, &to, to_bal + amount);
        Ok(())
    }

    pub fn transfer_from(
        env: Env,
        spender: Address,
        from: Address,
        to: Address,
        amount: i128,
    ) -> Result<(), TokenError> {
        if amount < 0 {
            return Err(TokenError::InvalidAmount);
        }
        spender.require_auth();
        let allowed = Self::allowance(env.clone(), from.clone(), spender.clone());
        if allowed < amount {
            return Err(TokenError::InsufficientAllowance);
        }
        let from_bal = read_balance(&env, &from);
        if from_bal < amount {
            return Err(TokenError::InsufficientBalance);
        }
        let key = DataKey::Allowance(from.clone(), spender);
        let cur_exp = env
            .storage()
            .persistent()
            .get::<DataKey, AllowanceValue>(&key)
            .map(|v| v.expiration_ledger)
            .unwrap_or(env.ledger().sequence());
        env.storage().persistent().set(
            &key,
            &AllowanceValue {
                amount: allowed - amount,
                expiration_ledger: cur_exp,
            },
        );
        write_balance(&env, &from, from_bal - amount);
        let to_bal = read_balance(&env, &to);
        write_balance(&env, &to, to_bal + amount);
        Ok(())
    }

    pub fn burn(env: Env, from: Address, amount: i128) -> Result<(), TokenError> {
        if amount < 0 {
            return Err(TokenError::InvalidAmount);
        }
        from.require_auth();
        let cur = read_balance(&env, &from);
        if cur < amount {
            return Err(TokenError::InsufficientBalance);
        }
        write_balance(&env, &from, cur - amount);
        Ok(())
    }

    pub fn burn_from(
        env: Env,
        spender: Address,
        from: Address,
        amount: i128,
    ) -> Result<(), TokenError> {
        if amount < 0 {
            return Err(TokenError::InvalidAmount);
        }
        spender.require_auth();
        let allowed = Self::allowance(env.clone(), from.clone(), spender.clone());
        if allowed < amount {
            return Err(TokenError::InsufficientAllowance);
        }
        let cur = read_balance(&env, &from);
        if cur < amount {
            return Err(TokenError::InsufficientBalance);
        }
        let key = DataKey::Allowance(from.clone(), spender);
        let cur_exp = env
            .storage()
            .persistent()
            .get::<DataKey, AllowanceValue>(&key)
            .map(|v| v.expiration_ledger)
            .unwrap_or(env.ledger().sequence());
        env.storage().persistent().set(
            &key,
            &AllowanceValue {
                amount: allowed - amount,
                expiration_ledger: cur_exp,
            },
        );
        write_balance(&env, &from, cur - amount);
        Ok(())
    }

    pub fn decimals(env: Env) -> Result<u32, TokenError> {
        Ok(read_meta(&env)?.decimal)
    }

    pub fn name(env: Env) -> Result<String, TokenError> {
        Ok(read_meta(&env)?.name)
    }

    pub fn symbol(env: Env) -> Result<String, TokenError> {
        Ok(read_meta(&env)?.symbol)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn test_faucet_transfer_and_allowance() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TestnetToken, ());
        let client = TestnetTokenClient::new(&env, &contract_id);

        let admin = Address::generate(&env);
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);

        client.initialize(
            &admin,
            &7,
            &String::from_str(&env, "Testnet Treasury Bill"),
            &String::from_str(&env, "tTBILL"),
        );

        client.faucet_drip(&alice, &100_0000000);
        assert_eq!(client.balance(&alice), 100_0000000);

        client.approve(&alice, &bob, &40_0000000, &1000);
        client.transfer_from(&bob, &alice, &bob, &25_0000000);
        assert_eq!(client.balance(&alice), 75_0000000);
        assert_eq!(client.balance(&bob), 25_0000000);
        assert_eq!(client.allowance(&alice, &bob), 15_0000000);
    }

    #[test]
    fn test_faucet_cap_rejects_oversize() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TestnetToken, ());
        let client = TestnetTokenClient::new(&env, &contract_id);

        let admin = Address::generate(&env);
        let alice = Address::generate(&env);
        client.initialize(
            &admin,
            &7,
            &String::from_str(&env, "Testnet USDC"),
            &String::from_str(&env, "tUSDC"),
        );

        let res = client.try_faucet_drip(&alice, &60_000_0000000);
        assert!(res.is_err());
    }
}
