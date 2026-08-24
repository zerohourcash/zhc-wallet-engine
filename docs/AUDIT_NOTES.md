# Audit Notes

This file separates signing functions from pure builders/readers.

## Functions That Use Private Keys

These functions sign data and must receive private keys only from trusted local
storage or user input:

- `keyPairFromSecret(secret)`
- `signGasFreeSenderSighash(wifOrHex, sighashHex)`
- `signZhcMessage(privateKey, message)`
- `buildRawZhcTxWithMeta(params)`
- `buildRawZhcUtxoReorgTxWithMeta(params)`
- `buildRawZhcUtxoSplitTxWithMeta(params)`
- `buildRawZhcFixedOutputsTxWithMeta(params)`
- `buildRawZrc20TxWithMeta(params)`
- `buildRawContractCallTxWithMeta(params)`
- `buildRawContractCreateTxWithMeta(params)`

The raw transaction builders sign locally and return transaction hex. They do
not broadcast.

Signing functions must never be called on a remote service that logs request
bodies. Keep `wifOrHex`/mnemonic material in the local application boundary.

## Functions That Do Not Sign

These functions are pure helpers or network readers:

- `abiMethodId`
- `abiEncodeUint256`
- `abiEncodeAddress`
- `abiCallData`
- `decodeZrc20TransferData`
- `tokenAmountToBaseUnits`
- `validateZhcAddress`
- `generateBip39ZhcWallet`
- `deriveBip39ZhcWallet`
- `generateZhcWallet24`
- `deriveZhcWalletFromMnemonic`
- `deriveZhcWalletFromLegacyMnemonic`
- `verifyZhcMessageSignature`
- `calculateSendPreflight`
- `runZhcContractCallPreflight`
- `fetchZrc20BalanceRaw`
- `filterSpendableZhcUtxosWithRpc`
- `ZhcRpcClient.call`
- `ZeroscanClient.getUtxos`

Wallet-generation functions create or derive secret material but do not sign a
transaction. Their return values must be handled with the same care as a private
key. Fresh generation uses WebCrypto and fails closed when secure randomness is
unavailable. Manual entropy is deterministic and requires at least 1024 input
characters; it is an application-assisted recovery feature, not a substitute
for collecting unpredictable input.

## Functions That Return Or Transform Secrets

These functions do not sign a transaction, but their inputs or outputs contain
wallet secrets:

- `recoverIssuedZhcWalletDat(file, password)`
- `recoverLegacyZhcWebWallet(fileText, password)`
- `buildWalletBackup(walletRows)`
- `encryptWalletBackup(backup, password)`
- `decryptWalletBackup(backup, password)`
- `parseWalletBackup(text, password?)`
- `encryptZhcWalletSecret(secret, password)`
- `decryptZhcWalletSecret(data, iv, salt, password)`

Call them only in a trusted local process. Do not send wallet files, passwords,
decrypted rows or returned WIF values to analytics, RPC, explorer or crash-log
services.

## Broadcast Functions

- `ZeroscanClient.broadcastRawTransaction(rawtx)`
- `ZhcRpcClient.sendRawTransaction(rawtx)`

Broadcast functions never need a private key if raw transaction hex is already
signed.

## Private Key Storage

This package does not store private keys or seed phrases. It implements the
PWA-compatible encrypted backup format, but persistence, PIN/session handling
and backup UX belong to the embedding application.

The package does not intentionally log key material, cache user private keys, or
include supplied secret strings in thrown error messages. It keeps only a lazy
`ECPair` factory singleton, which contains curve helpers and no user key.

## Fee, Dust and UTXO Safety Notes

- Native ZHC outputs below `ZHC_STANDARD_DUST_SAT` are rejected before signing.
- The current node-standard dust threshold is `0.01 ZHC`; an output exactly at
  the threshold is valid.
- Fee is calculated as the maximum of the recommended floor, explicit user fee
  and byte-size estimate.
- `maxFeeZhc` can be supplied to transaction builders to reject excessive fees
  from highly fragmented UTXO sets.
- Unknown script types, malformed outpoints and immature coinbase/coinstake-like
  UTXO are filtered before signing.
- Applications can confirm recent explorer outpoints with
  `filterSpendableZhcUtxosWithRpc` before selecting inputs.

Applications should still run `testmempoolaccept` or an equivalent preflight
when an RPC endpoint is available.

## ABI/ZRC20 Safety Notes

- `abiEncodeUint256` rejects negative values and values larger than `2^256 - 1`.
- `abiCallData` accepts only exact 32-byte encoded argument words.
- `tokenAmountToBaseUnits` rejects extra decimal precision instead of truncating
  silently.
- `decodeZrc20TransferData` verifies the `transfer(address,uint256)` selector,
  recipient word, amount word and absence of unexpected tail data.
- Contract call/create builders use explicit node-compatible pushdata and put
  the contract output first, matching the current ZHC Wallet transaction flow.

For high-value transactions, decode calldata with an independent implementation
before signing.
