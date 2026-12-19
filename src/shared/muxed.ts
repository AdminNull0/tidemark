import { MuxedAccount, Account, StrKey } from '@stellar/stellar-sdk';

/**
 * Derive a deterministic Stellar Protocol 30 Muxed Deposit Address (M...)
 * from a base treasury G... address and a u64 sub-account vault memo ID.
 */
export function deriveMuxedVaultAddress(baseAddress: string, memoId: number | string): string {
  if (!StrKey.isValidEd25519PublicKey(baseAddress)) {
    throw new Error('Invalid Stellar G... public key');
  }
  const cleanId = String(memoId).trim();
  if (!/^\d+$/.test(cleanId)) {
    throw new Error('Vault memo ID must be a non-negative unsigned 64-bit integer');
  }
  const bigId = BigInt(cleanId);
  if (bigId > 18446744073709551615n) {
    throw new Error('Vault memo ID exceeds u64 max');
  }
  const dummyAccount = new Account(baseAddress, '0');
  const muxed = new MuxedAccount(dummyAccount, cleanId);
  return muxed.accountId();
}

/**
 * Inspect and decode a Stellar Muxed Account (M...) back into base G... + u64 memo ID.
 */
export function inspectMuxedVaultAddress(muxedAddress: string): {
  baseAddress: string;
  memoId: string;
} {
  if (!StrKey.isValidMed25519PublicKey(muxedAddress)) {
    throw new Error('Invalid Stellar M... muxed account address');
  }
  const parsed = MuxedAccount.fromAddress(muxedAddress, '0');
  return {
    baseAddress: parsed.baseAccount().accountId(),
    memoId: parsed.id(),
  };
}
