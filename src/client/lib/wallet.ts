import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { isConnected, requestAccess, signTransaction } from '@stellar/freighter-api';

export interface ActiveWallet {
  mode: 'session' | 'freighter';
  address: string;
  signXdr: (xdr: string, networkPassphrase: string) => Promise<string>;
}

/**
 * Creates a fresh in-memory Testnet Keypair funded via Stellar Friendbot.
 * Secret key never touches localStorage/sessionStorage or disk (RFC 10017 compliant).
 */
export async function createFriendbotSessionWallet(): Promise<ActiveWallet> {
  const kp = Keypair.random();
  const address = kp.publicKey();
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`);
  if (!res.ok) {
    const text = await res.text();
    if (!text.includes('createAccountAlreadyExist')) {
      throw new Error(`Friendbot funding failed (${res.status})`);
    }
  }
  return {
    mode: 'session',
    address,
    signXdr: async (xdr: string, networkPassphrase: string) => {
      const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}

export async function connectFreighterWallet(): Promise<ActiveWallet> {
  const status = await isConnected();
  if (!status.isConnected) {
    throw new Error('Freighter wallet extension is not detected in this browser.');
  }
  const access = await requestAccess();
  if (access.error || !access.address) {
    throw new Error(access.error || 'Freighter access was declined.');
  }
  return {
    mode: 'freighter',
    address: access.address,
    signXdr: async (xdr: string, networkPassphrase: string) => {
      const signed = await signTransaction(xdr, { networkPassphrase });
      if (signed.error || !signed.signedTxXdr) {
        throw new Error(signed.error || 'Transaction signing cancelled in Freighter.');
      }
      return signed.signedTxXdr;
    },
  };
}
