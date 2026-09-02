# ZHC Wallet Engine

[![test](https://github.com/zerohourcash/zhc-wallet-engine/actions/workflows/test.yml/badge.svg)](https://github.com/zerohourcash/zhc-wallet-engine/actions/workflows/test.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Frontend-free TypeScript engine for ZHC Wallet.

## ZHC Wallet Desktop For Windows

The official public Windows release is available from
[`ZHC Wallet Desktop v0.2.133`](https://github.com/zerohourcash/zhc-wallet-engine/releases/tag/wallet-desktop-v0.2.133).
For a normal installation, download
[`zhc-wallet-desktop-windows-x64-setup.exe`](https://github.com/zerohourcash/zhc-wallet-engine/releases/download/wallet-desktop-v0.2.133/zhc-wallet-desktop-windows-x64-setup.exe).
An MSI package and `SHA256SUMS.txt` are included in the same release.

Version 0.2.133 uses the wallet's black Windows title bar, has no console
window, imports only the private-key-backed addresses explicitly marked as
`purpose=receive` in a local ZHCASH `wallet.dat`, and manages the official
ZHC Installer and zhp2pproxy modules from native Desktop settings.

The desktop application uses Tauri 2 and keeps local-node RPC access and
`wallet.dat` discovery/import inside its Rust process. It does not require a
separate local agent. The browser PWA remains available at
[`wallet.zeroscan.st`](https://wallet.zeroscan.st/).

This repository contains the reusable wallet core only. It does not include the
PWA interface, branding, music, Easter eggs, application screens, production
secrets, relayer private keys, or server-only business logic.

## ZHCASH Functionality In Brief

- **Wallets:** create and restore ZHC addresses from BIP39, multilingual seed
  phrases, ZHLink, WIF, encrypted `wallet.dat`, legacy keyfiles and PWA backups;
  validate addresses and sign ownership messages locally.
- **Native ZHC:** obtain and verify UTXO, calculate MAX/fees, select mature
  inputs, build and locally sign payments with change and an optional explicit
  service-fee output.
- **ZRC20 tokens:** read `balanceOf`, handle token decimals exactly, encode and
  decode transfers, reserve ZHC for contract gas and build signed token
  transactions.
- **Smart contracts:** encode ABI calls, build call/deployment transactions,
  support `OP_CALL`, `OP_CREATE` and gas-free `OP_SENDER`, and dry-run calls with
  decoded exceptions and Solidity panic codes.
- **UTXO maintenance:** filter spent, immature, pending or reserved outputs;
  split, consolidate and reorganize fragmented UTXO; replace or quarantine a
  failed input safely before rebuilding.
- **Safe submission:** enforce dust and maximum-fee limits, inspect the signed
  result, run `testmempoolaccept`, broadcast the unchanged raw transaction and
  distinguish a definite rejection from an uncertain network timeout.
- **Connectivity:** use ordered JSON-RPC and ZeroScan fallbacks or inject a
  caller-provided HTTPS, local-node or P2P-proxy transport. Signing and wallet
  secrets never leave the local application.

## Engine Capabilities

### Wallet creation, recovery and backup

- ZHC network constants.
- ZHC private key / WIF helpers.
- Secure BIP39 ZHC wallet generation and multilingual restore.
- Current and legacy 24-word ZHLink wallet generation and restore.
- Optional deterministic manual entropy compatible with the current ZHC Wallet.
- ZHC address validation.
- Local recovery of encrypted ZHCASH Core/Qt `wallet.dat` issued receive keys.
- Local recovery of legacy ZHC Web Wallet/Qtum keyfiles (`version: 0.1`).
- Plain and authenticated encrypted PWA backup creation and restore.

### Transaction construction

- Raw ZHC transaction builder.
- UTXO selection, split, fixed-output and consolidation helpers.
- Dust, fee and optional `maxFeeZhc` guards for fragmented UTXO sets.
- ZRC20 transfer transaction builder.
- ABI helpers and raw contract call/deployment builders.
- Node-compatible `OP_CALL`, `OP_CREATE` and gas-free `OP_SENDER` scripts.
- ZRC20 calldata decoder for independent UI/preflight checks.
- Gas-free sender signature helper.

### Preflight and transaction safety

- MAX/send calculation with native gas and service-fee reserves for every PWA
  network identifier.
- Immature stake/coinbase filtering and optional `gettxout` verification.
- `callcontract` dry-run parsing, Solidity panic decoding and optional truthy
  output enforcement.
- ZRC20 on-chain `balanceOf` preflight and exact unit formatting.
- User/network/internal transaction-error classification.
- ZHC ownership-message challenge signing and verification.

### Network access

- JSON-RPC client with endpoint fallback and typed UTXO, preflight and broadcast
  helpers.
- ZeroScan client with endpoint fallback.
- Caller-injected RPC interfaces for applications with custom HTTPS, local-node
  or P2P proxy transports.

## PWA Wallet Feature Catalogue

The production PWA uses this portable ZHC core together with application and
server layers. Its complete product surface includes:

- encrypted local multi-account storage, PIN unlock and wallet backup/import;
- ZHC, USDZ/ZRC20, contract calls, contract deployment, UTXO reorganization,
  dry-run and mempool preflight;
- Bitcoin, Qtum, Ethereum, Polygon, BNB Chain, opBNB, TRON, Solana, TON,
  Erachain and user-defined EVM accounts, including configured testnets;
- native assets, fungible tokens, NFTs, activity and explorer links;
- Locked Growth DEX, swaps, locks, DeFi/farming/staking and contract tools;
- gas-free USDZ, gifts, airdrops, offline/gift cheques and payment routes;
- wallet chat, signed wallet proofs, dApp actions/browser and WalletConnect-like
  local signing flows;
- WebSocket realtime updates with HTTPS API/RPC fallback and optional
  `zhp2pproxy`/WebRTC recovery paths;
- installable offline PWA/Android shell, lazy chain SDK loading, on-demand game
  caching, music, notifications and branded wallet shells.

UI, IndexedDB, service worker, realtime sockets, DEX product rules, games,
music, server relayers and private service configuration remain in the PWA.
They are documented here so library users can see the complete system boundary;
they are not falsely exposed as frontend-free engine functions. See the detailed
[`PWA capability matrix`](docs/PWA_CAPABILITIES.md).

## Build And Install

```bash
git clone https://github.com/zerohourcash/zhc-wallet-engine.git
cd zhc-wallet-engine
npm ci
npm run check
npm pack
npm install /path/to/zerohourcash-zhc-wallet-engine-0.3.0.tgz
```

Run the final `npm install` command in the consuming project. The package is
currently built from the official GitHub repository. The npm package name is
reserved in the manifest, but npm publication is not yet advertised as
available.

Node.js 20.19 or newer is required.

## Basic Usage

```ts
import {
  generateBip39ZhcWallet,
  buildRawZhcTxWithMeta,
  ZeroscanClient,
} from "@zerohourcash/zhc-wallet-engine";

const wallet = generateBip39ZhcWallet(12);
console.log(wallet.address); // Keep mnemonic and privateKeyWif private.

const zeroscan = new ZeroscanClient();
const utxos = await zeroscan.getUtxos(wallet.address);

const tx = buildRawZhcTxWithMeta({
  wifOrHex: wallet.privateKeyWif,
  fromAddress: wallet.address,
  toAddress: "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi",
  amountZhc: 1,
  utxos,
});

console.log(tx.hex);
```

Wallet generation fails closed when WebCrypto secure randomness is unavailable.
For an application-assisted manual entropy flow, pass at least 1024 characters:

```ts
const wallet = generateBip39ZhcWallet(24, {
  manualEntropy: userCollectedEntropy,
});
```

Use `deriveZhcWalletFromMnemonic()` when an application must restore either a
supported BIP39 phrase or a legacy ZHLink 24-word phrase.

## Correct Transaction Submission Sequence

Every send must follow the same pipeline. `callcontract` and
`testmempoolaccept` solve different problems and neither one may replace the
other.

1. **Freeze the request.** Read the selected network, sender, recipient,
   amount, asset/contract and user-selected fee once. Disable the confirmation
   button so the same request cannot be started twice.
2. **Validate the intent.** Validate addresses, amount precision, token
   decimals and the expected chain. Run `calculateSendPreflight()` to calculate
   MAX and reserve the native network fee plus any explicitly displayed service
   fee. A token balance never pays the native network fee.
3. **Prepare and dry-run contract data.** For ZRC20, fetch `balanceOf` with
   `fetchZrc20BalanceRaw()` and reject an insufficient token balance. Construct
   the exact calldata. Before signing a contract call, run
   `runZhcContractCallPreflight()` with the same contract, calldata, sender and
   gas limit. Treat an exception, panic, false result when truth is required, or
   unavailable mandatory dry-run as a stop condition.
4. **Fetch spendable UTXO.** Load UTXO from the preferred source with fallback,
   exclude outpoints already pending/reserved locally, remove immature staking
   and coinbase outputs, and verify recent outpoints with
   `filterSpendableZhcUtxosWithRpc()`. The RPC verification failure may fall
   back to explorer data, but it does not permit skipping the mempool test.
5. **Build and sign locally.** Use the appropriate `buildRaw*WithMeta()`
   function. Set `maxFeeZhc` to the maximum fee accepted on the confirmation
   screen. Private keys, mnemonic, PIN and wallet passwords must never be sent
   to RPC, ZeroScan, a proxy or a relayer.
6. **Verify the signed result.** Before broadcast, compare the final recipient,
   amount, fee, change, contract and calldata against the frozen request. Show
   the resulting fee and received amount to the user. Reserve every
   `selectedOutpoint` so another send cannot reuse it.
7. **Test the exact raw transaction.** Call
   `rpc.testMempoolAccept(transaction.hex)`. Continue only when `allowed` is
   exactly `true`. Show `reject-reason` to the user after classifying it with
   `classifyTransactionError()`.
8. **Broadcast once.** Submit the same, unchanged signed hex with
   `rpc.sendRawTransaction()`. A ZeroScan broadcast endpoint may be used as a
   fallback, but only receives the already signed transaction. Never rebuild or
   sign silently between mempool test and broadcast.
9. **Persist pending state immediately.** Save the txid, raw-transaction hash,
   selected outpoints, account and timestamp; then invalidate balance, UTXO and
   activity caches. Refresh through WebSocket when available and HTTPS polling
   otherwise until the transaction is confirmed or definitively rejected.
10. **Handle uncertain network errors safely.** A timeout after broadcast does
    not mean failure. Search for the locally known txid and reconcile the
    mempool/chain before releasing reserved UTXO or allowing a retry. After
    confirmation, clear the reservation and refresh balances and activity from
    authoritative data.

A minimal native ZHC flow looks like this:

```ts
import {
  buildRawZhcTxWithMeta,
  filterSpendableZhcUtxosWithRpc,
  ZhcRpcClient,
  ZeroscanClient,
} from "@zerohourcash/zhc-wallet-engine";

const rpc = new ZhcRpcClient({
  endpoints: [userRpc, "https://rpc.zeroscan.st"],
});
const zeroscan = new ZeroscanClient();

const fetched = await zeroscan.getUtxos(fromAddress);
const available = fetched.filter(
  (utxo) => !reservedOutpoints.has(
    `${utxo.transactionId}:${utxo.outputIndex}`.toLowerCase(),
  ),
);
const spendable = await filterSpendableZhcUtxosWithRpc(
  available,
  (txid, vout, includeMempool) =>
    rpc.getTxOut(txid, vout, includeMempool),
);

const transaction = buildRawZhcTxWithMeta({
  wifOrHex: privateKeyWif,
  fromAddress,
  toAddress,
  amountZhc,
  utxos: spendable,
  maxFeeZhc: confirmedMaximumFee,
});

// The application verifies transaction metadata and reserves these outpoints.
for (const outpoint of transaction.selectedOutpoints) {
  reservedOutpoints.add(outpoint.toLowerCase());
}

const mempool = await rpc.testMempoolAccept(transaction.hex);
if (!mempool.allowed) {
  for (const outpoint of transaction.selectedOutpoints) {
    reservedOutpoints.delete(outpoint.toLowerCase());
  }
  throw new Error(
    mempool["reject-reason"] || mempool.rejectReason || "Transaction rejected",
  );
}

const txid = await rpc.sendRawTransaction(transaction.hex);
// Persist txid/pending state, invalidate caches and begin confirmation polling.
```

For a contract or ZRC20 transfer, insert the balance check and `callcontract`
dry-run at step 3, then perform steps 4–10 with the exact signed contract
transaction. Dry-run proves contract execution; `testmempoolaccept` separately
checks UTXO availability, scripts, fees and current mempool policy.

### Failure Recovery And Problematic UTXO

Do not retry every failure by blindly broadcasting again. First decide whether
the transaction was definitely rejected, definitely accepted, or has an
unknown result.

| Error or condition | Correct action |
| --- | --- |
| `missing-inputs`, spent input, or `gettxout` returns `null` | Refresh UTXO from RPC/explorer, remove the missing outpoint from the candidate set, rebuild and sign a new transaction, inspect it again, then rerun `testmempoolaccept`. |
| Immature coinbase/coinstake | Exclude that outpoint until it has more than 500 confirmations. Select mature UTXO and rebuild. |
| Mempool conflict or an input reserved by another local pending transaction | Keep the outpoint reserved for the known pending transaction. Select different unreserved UTXO only after checking that the earlier transaction exists. |
| Too many inputs, transaction too large, or an excessive fee | Prefer fewer and larger UTXO. If necessary, offer a separate consolidation transaction; never hide its fee inside the requested payment. |
| Fee below relay minimum | Recalculate the fee. Rebuild and resign only after the new fee is shown and accepted by the user. Rerun the mempool test. |
| Dust output or dust change | Correct the amount/change policy or choose a better UTXO combination. Do not silently add dust change to a service fee. |
| Contract exception, panic, false result, or insufficient token balance | Do not replace UTXO as the first response. Correct calldata, amount, allowance/state or gas limit and repeat `callcontract`; only then rebuild the transaction. |
| Script verification, bad signature, wrong sender, or malformed transaction | Stop automatic retries. Treat this as a key/account mismatch or application bug; changing UTXO does not make an invalid signature safe. |
| `already in mempool`, `already known`, or already confirmed | Treat the earlier transaction as the result, restore its pending record if necessary and monitor that txid. Do not build a replacement payment. |
| RPC/HTTP timeout before broadcast started | No transaction was submitted. Release the temporary reservation, switch endpoint if available, refresh UTXO and restart preflight. |
| Timeout, disconnect, or HTTP error during/after broadcast | Outcome is unknown. Keep all selected outpoints reserved, calculate/retain the local txid, and search RPC, mempool and explorers. Retry only the identical signed hex when the endpoint supports idempotent rebroadcast; never create a second payment until absence is established. |
| Node policy differs between fallback endpoints | Prefer the node that will broadcast. Run the final `testmempoolaccept` and `sendrawtransaction` through that same endpoint when possible. A rejection from the broadcaster wins over an earlier successful simulation elsewhere. |

Maintain an application-local UTXO state for every outpoint:

- `available` — may participate in selection;
- `reserved` — selected by an operation that has not reached a definite result;
- `pending` — belongs to a known mempool transaction;
- `quarantined` — rejected as spent, immature, malformed or temporarily
  conflicting, with the reason and last check time;
- `spent` — confirmed spent and never selected again.

When a particular input is proven unusable, quarantine only that outpoint and
try another UTXO. When the rejection does not identify an input, verify every
selected outpoint with `gettxout(txid, vout, true)`: discard `null` results,
keep valid results, rebuild once from the remaining/current UTXO set, and run
the complete dry-run and mempool sequence again. Limit automatic rebuilding to
a small bounded number of attempts (for example three); repeated rejection
must be shown to the user instead of creating an infinite signing loop.

Changing any input changes the transaction and its txid. Therefore every UTXO
replacement requires a completely new local build, signature inspection and
`testmempoolaccept`. Never send a raw transaction that differs from the one the
user confirmed without displaying the changed fee, amount and outputs again.

## wallet.dat Recovery

```ts
import { recoverIssuedZhcWalletDat } from "@zerohourcash/zhc-wallet-engine";

const result = await recoverIssuedZhcWalletDat(
  await selectedFile.arrayBuffer(),
  password,
);

for (const wallet of result.issued) {
  // Encrypt wallet.privateKeyWif in application-local storage before saving it.
  console.log(wallet.address, wallet.label);
}
```

Recovery runs locally. It currently supports encrypted Core-style records using
derivation method `0` and imports only addresses explicitly marked as issued
`receive` addresses. It does not upload the file or password.

## ZRC20 Transfer

```ts
import { buildRawZrc20TxWithMeta } from "@zerohourcash/zhc-wallet-engine";

const tx = buildRawZrc20TxWithMeta({
  wifOrHex: "L...",
  fromAddress: "Z...",
  toAddress: "Z...",
  token: {
    contract: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
    addressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
    symbol: "USDZ",
    decimals: 8,
    balance: 0,
  },
  amountHuman: 0.1,
  gasContractZhc: 0.4,
  utxos,
});
```

## Design Rule

The engine stays UI-neutral. Any app can build its own interface on top of this
package, but the cryptographic and transaction-building logic can be audited
separately.

## Multichain Direction

ZHC is the first stable engine layer. Other blockchains should be added through
adapters, not mixed into the ZHC raw transaction module. See
[`docs/MULTICHAIN.md`](docs/MULTICHAIN.md).

The non-ZHC adapters are exported as typed placeholders and intentionally throw
`ChainAdapterNotImplementedError` until each chain is implemented and tested.

## Documentation

- [`docs/API.md`](docs/API.md) - public API reference.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) - module layout.
- [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) - threat model and app checks.
- [`docs/AUDIT_NOTES.md`](docs/AUDIT_NOTES.md) - signing vs non-signing functions.
- [`docs/MULTICHAIN.md`](docs/MULTICHAIN.md) - adapter plan.
- [`docs/PWA_CAPABILITIES.md`](docs/PWA_CAPABILITIES.md) - full PWA/engine
  capability and ownership matrix.

## Examples

```bash
npm run examples
```

Individual examples live in [`examples/`](examples/).

## Development

```bash
npm install
npm test
npm run build
npm run examples
```

Cryptographic runtime dependencies are pinned to the exact versions used by the
current ZHC Wallet. Newer major releases are not adopted automatically: their
randomness/runtime requirements must first pass the offline and deterministic
wallet compatibility tests.

## Security

Never commit real private keys, seed phrases, production relayer keys, API
tokens, or server-only credentials. See [`SECURITY.md`](SECURITY.md).

The engine does not store keys, does not broadcast from signing builders and
does not intentionally log or echo private key material in errors. Applications
should still decode raw transactions/calldata and run mempool preflight before
broadcast.

## Version 0.3.0

This release exposes the portable recovery and safety capabilities used by the
current PWA:

- encrypted `wallet.dat`, legacy Web Wallet and PWA backup recovery;
- authenticated local secret encryption compatible with PWA backup v1;
- message signing/verification and send/MAX preflight;
- contract dry-run and ZRC20 balance preflight;
- transaction error classification and expanded public documentation.

See [`CHANGELOG.md`](CHANGELOG.md) for release details.
