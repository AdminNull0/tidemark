import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from '@stellar/stellar-sdk'
import crypto from 'node:crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(__dirname, '..')
const WASM_DIR = path.join(APP_ROOT, 'contracts', 'target', 'wasm32v1-none', 'release')
const OUT_FILE = path.join(APP_ROOT, 'src', 'shared', 'deployments.testnet.json')

const RPC_URL = 'https://soroban-testnet.stellar.org'
const HORIZON_URL = 'https://horizon-testnet.stellar.org'
const PASSPHRASE = Networks.TESTNET
const server = new rpc.Server(RPC_URL)

async function fund(kp, label) {
  const pub = kp.publicKey()
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(pub)}`)
  if (!res.ok) {
    const txt = await res.text()
    if (!txt.includes('createAccountAlreadyExist')) {
      throw new Error(`Friendbot failed for ${label}: ${res.status} ${txt}`)
    }
  }
  console.log(`[funded] ${label}: ${pub}`)
}

async function sendOp(kp, op, label) {
  const account = await server.getAccount(kp.publicKey())
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(60)
    .build()

  const prepared = await server.prepareTransaction(tx)
  prepared.sign(kp)
  const sent = await server.sendTransaction(prepared)
  if (sent.status === 'ERROR') {
    throw new Error(`sendTransaction ERROR on ${label}: ${JSON.stringify(sent.errorResult?.toXDR('base64') || sent)}`)
  }
  const hash = sent.hash
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500))
    const poll = await server.getTransaction(hash)
    if (poll.status === 'SUCCESS') {
      console.log(`[tx OK] ${label} -> ${hash}`)
      return { hash, poll }
    }
    if (poll.status === 'FAILED') {
      throw new Error(`tx FAILED on ${label} (${hash}): ${JSON.stringify(poll)}`)
    }
  }
  throw new Error(`tx TIMEOUT on ${label} (${hash})`)
}

async function uploadWasm(kp, wasmFile, label) {
  const wasm = readFileSync(path.join(WASM_DIR, wasmFile))
  const op = Operation.uploadContractWasm({ wasm })
  const { hash } = await sendOp(kp, op, `upload:${label}`)
  const wasmHash = crypto.createHash('sha256').update(wasm).digest()
  return { hash, wasmHash }
}

async function createContract(kp, wasmHash, label) {
  const salt = crypto.randomBytes(32)
  const op = Operation.createCustomContract({
    address: Address.fromString(kp.publicKey()),
    wasmHash,
    salt,
  })
  const { hash, poll } = await sendOp(kp, op, `deploy:${label}`)
  const contractId = Address.fromScVal(poll.returnValue).toString()
  console.log(`[contract] ${label}: ${contractId}`)
  return { hash, contractId }
}

async function invoke(kp, contractId, method, args, label) {
  const c = new Contract(contractId)
  const op = c.call(method, ...args)
  return sendOp(kp, op, label)
}

async function main() {
  const admin = Keypair.random()
  const pub1 = Keypair.random()
  const pub2 = Keypair.random()
  const pub3 = Keypair.random()
  const lender = Keypair.random()
  const borrower = Keypair.random()

  await Promise.all([
    fund(admin, 'admin'),
    fund(pub1, 'publisher1'),
    fund(pub2, 'publisher2'),
    fund(pub3, 'publisher3'),
    fund(lender, 'lenderDemo'),
    fund(borrower, 'borrowerDemo'),
  ])

  const tokenWasm = await uploadWasm(admin, 'testnet_token.wasm', 'testnet_token')
  const guardWasm = await uploadWasm(admin, 'oracle_guard.wasm', 'oracle_guard')
  const repoWasm = await uploadWasm(admin, 'repo_market.wasm', 'repo_market')

  const tbill = await createContract(admin, tokenWasm.wasmHash, 'tTBILL')
  const tusdc = await createContract(admin, tokenWasm.wasmHash, 'tUSDC')
  const oracleGuard = await createContract(admin, guardWasm.wasmHash, 'oracle_guard')
  const repoMarket = await createContract(admin, repoWasm.wasmHash, 'repo_market')

  const proofs = []
  const record = (label, txHash) => proofs.push({ label, hash: txHash, explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}` })

  // Initialize tokens
  const initTbill = await invoke(
    admin,
    tbill.contractId,
    'initialize',
    [
      new Address(admin.publicKey()).toScVal(),
      nativeToScVal(7, { type: 'u32' }),
      nativeToScVal('Tokenized T-Bill (Testnet)', { type: 'string' }),
      nativeToScVal('tTBILL', { type: 'string' }),
    ],
    'tTBILL.initialize',
  )
  record('tTBILL.initialize', initTbill.hash)

  const initTusdc = await invoke(
    admin,
    tusdc.contractId,
    'initialize',
    [
      new Address(admin.publicKey()).toScVal(),
      nativeToScVal(7, { type: 'u32' }),
      nativeToScVal('Testnet USDC', { type: 'string' }),
      nativeToScVal('tUSDC', { type: 'string' }),
    ],
    'tUSDC.initialize',
  )
  record('tUSDC.initialize', initTusdc.hash)

  // Initialize OracleGuard (3 publishers, 7-day staleness window, 150 bps max spread)
  const feedsVec = xdr.ScVal.scvVec([
    new Address(pub1.publicKey()).toScVal(),
    new Address(pub2.publicKey()).toScVal(),
    new Address(pub3.publicKey()).toScVal(),
  ])
  const initGuard = await invoke(
    admin,
    oracleGuard.contractId,
    'initialize',
    [
      new Address(admin.publicKey()).toScVal(),
      feedsVec,
      nativeToScVal(604800n, { type: 'u64' }),
      nativeToScVal(150, { type: 'u32' }),
    ],
    'oracle_guard.initialize',
  )
  record('oracle_guard.initialize', initGuard.hash)

  // Initialize RepoMarket (85% LTV, 92% liq, 5% bonus, 0.25% fee)
  const initRepo = await invoke(
    admin,
    repoMarket.contractId,
    'initialize',
    [
      new Address(admin.publicKey()).toScVal(),
      new Address(oracleGuard.contractId).toScVal(),
      new Address(tbill.contractId).toScVal(),
      new Address(tusdc.contractId).toScVal(),
      nativeToScVal(8500, { type: 'u32' }),
      nativeToScVal(9200, { type: 'u32' }),
      nativeToScVal(500, { type: 'u32' }),
      nativeToScVal(25, { type: 'u32' }),
    ],
    'repo_market.initialize',
  )
  record('repo_market.initialize', initRepo.hash)

  // Submit 3 healthy TBILL NAV quotes (~$1.0420)
  const q1 = await invoke(
    pub1,
    oracleGuard.contractId,
    'submit_quote',
    [
      new Address(pub1.publicKey()).toScVal(),
      nativeToScVal('TBILL', { type: 'symbol' }),
      nativeToScVal(10_420_000n, { type: 'i128' }),
    ],
    'oracle_guard.submit_quote(pub1)',
  )
  record('oracle_guard.submit_quote#1', q1.hash)

  const q2 = await invoke(
    pub2,
    oracleGuard.contractId,
    'submit_quote',
    [
      new Address(pub2.publicKey()).toScVal(),
      nativeToScVal('TBILL', { type: 'symbol' }),
      nativeToScVal(10_425_000n, { type: 'i128' }),
    ],
    'oracle_guard.submit_quote(pub2)',
  )
  record('oracle_guard.submit_quote#2', q2.hash)

  const q3 = await invoke(
    pub3,
    oracleGuard.contractId,
    'submit_quote',
    [
      new Address(pub3.publicKey()).toScVal(),
      nativeToScVal('TBILL', { type: 'symbol' }),
      nativeToScVal(10_418_000n, { type: 'i128' }),
    ],
    'oracle_guard.submit_quote(pub3)',
  )
  record('oracle_guard.submit_quote#3', q3.hash)

  // Mint initial balances for demo lender & borrower
  const E7 = 10_000_000n
  await invoke(
    admin,
    tusdc.contractId,
    'mint',
    [new Address(lender.publicKey()).toScVal(), nativeToScVal(250_000n * E7, { type: 'i128' })],
    'tUSDC.mint(lender)',
  )
  await invoke(
    admin,
    tbill.contractId,
    'mint',
    [new Address(borrower.publicKey()).toScVal(), nativeToScVal(50_000n * E7, { type: 'i128' })],
    'tTBILL.mint(borrower)',
  )
  await invoke(
    admin,
    tusdc.contractId,
    'mint',
    [new Address(borrower.publicKey()).toScVal(), nativeToScVal(5_000n * E7, { type: 'i128' })],
    'tUSDC.mint(borrower)',
  )

  // Lender supplies 150,000 tUSDC
  const sup = await invoke(
    lender,
    repoMarket.contractId,
    'supply_usdc',
    [new Address(lender.publicKey()).toScVal(), nativeToScVal(150_000n * E7, { type: 'i128' })],
    'repo_market.supply_usdc',
  )
  record('repo_market.supply_usdc', sup.hash)

  // Borrower opens Repo #1 (20,000 tTBILL -> 12,000 tUSDC, 14 days, muxed memo 1001) and repays it
  const open1 = await invoke(
    borrower,
    repoMarket.contractId,
    'open_repo',
    [
      new Address(borrower.publicKey()).toScVal(),
      nativeToScVal(1001n, { type: 'u64' }),
      nativeToScVal(20_000n * E7, { type: 'i128' }),
      nativeToScVal(12_000n * E7, { type: 'i128' }),
      nativeToScVal(14, { type: 'u32' }),
    ],
    'repo_market.open_repo#1',
  )
  record('repo_market.open_repo#1', open1.hash)

  const repay1 = await invoke(
    borrower,
    repoMarket.contractId,
    'repay_repo',
    [new Address(borrower.publicKey()).toScVal(), nativeToScVal(1n, { type: 'u64' })],
    'repo_market.repay_repo#1',
  )
  record('repo_market.repay_repo#1', repay1.hash)

  // Leave Repo #2 active for live judge inspection
  const open2 = await invoke(
    borrower,
    repoMarket.contractId,
    'open_repo',
    [
      new Address(borrower.publicKey()).toScVal(),
      nativeToScVal(1002n, { type: 'u64' }),
      nativeToScVal(15_000n * E7, { type: 'i128' }),
      nativeToScVal(10_000n * E7, { type: 'i128' }),
      nativeToScVal(30, { type: 'u32' }),
    ],
    'repo_market.open_repo#2',
  )
  record('repo_market.open_repo#2', open2.hash)

  const manifest = {
    network: 'testnet',
    networkPassphrase: PASSPHRASE,
    rpcUrl: RPC_URL,
    horizonUrl: HORIZON_URL,
    protocolVersion: 30,
    deployedAt: new Date().toISOString(),
    contracts: {
      tbillToken: tbill.contractId,
      tusdcToken: tusdc.contractId,
      oracleGuard: oracleGuard.contractId,
      repoMarket: repoMarket.contractId,
    },
    accounts: {
      admin: admin.publicKey(),
      lenderDemo: lender.publicKey(),
      borrowerDemo: borrower.publicKey(),
      publishers: [pub1.publicKey(), pub2.publicKey(), pub3.publicKey()],
    },
    proofTransactions: proofs,
  }

  writeFileSync(OUT_FILE, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log('\nDONE! Wrote manifest to', OUT_FILE)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
