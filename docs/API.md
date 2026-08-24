# API Reference

This document lists the public API exported from `@zerohourcash/zhc-wallet-engine`.

## Top-Level Imports

```ts
import {
  generateBip39ZhcWallet,
  deriveBip39ZhcWallet,
  deriveZhcWalletFromMnemonic,
  buildRawZhcTxWithMeta,
  buildRawZrc20TxWithMeta,
  filterSpendableZhcUtxosWithRpc,
  ZhcRpcClient,
  ZeroscanClient,
} from "@zerohourcash/zhc-wallet-engine";
```

## Wallets

### `generateBip39ZhcWallet(wordCount?, derivationPathOrOptions?)`

Creates a local ZHC wallet from a fresh BIP39 mnemonic.

- `wordCount`: `12` or `24`, default `12`.
- `derivationPath`: legacy second-string argument, default
  `m/44'/0'/0'/0/0`.
- `options.derivationPath`: derivation path in the options form.
- `options.manualEntropy`: optional deterministic entropy source; it must contain
  at least 1024 characters.

Returns address, WIF private key, mnemonic words and derivation path.

Generation uses WebCrypto and throws instead of falling back to weak randomness.

### `deriveBip39ZhcWallet(mnemonic, derivationPath?)`

Restores a ZHC wallet from a valid BIP39 phrase in English, Spanish, French,
Italian, Portuguese, Czech, Korean, Japanese or Simplified Chinese.

### Legacy-compatible wallet helpers

- `generateZhcWallet24(options?)` creates a current 24-word ZHLink wallet.
- `deriveZhcWalletFromMnemonic(mnemonic, derivationPath?)` automatically restores
  supported BIP39 or legacy ZHLink phrases.
- `deriveZhcWalletFromLegacyMnemonic(mnemonic)` restores only ZHLink phrases.
- `isZhlinkMnemonic(mnemonic)` validates the legacy phrase shape and wordlist.
- `zhlinkMnemonicFromPrivateKeyHex(hex)` and
  `privateKeyHexFromZhlinkMnemonic(mnemonic)` provide the reversible legacy
  representation used by existing ZHC Wallet accounts.

## Raw ZHC Transactions

### `buildRawZhcTxWithMeta(params)`

Builds and signs a native ZHC transaction locally.

Signs with:

- `params.wifOrHex`

Does not broadcast. Returns:

- raw transaction hex;
- selected outpoints;
- fee;
- change;
- estimated size.

Optional safety parameters:

- `feeZhc`: explicit user fee. The engine still applies the recommended minimum
  and byte-size fee if they are higher.
- `maxFeeZhc`: hard upper bound. The builder throws if selected UTXO would make
  the transaction exceed this fee.

### `buildRawZhcUtxoSplitTxWithMeta(params)`

Splits one large UTXO into multiple outputs on the same address.

### `buildRawZhcUtxoReorgTxWithMeta(params)`

Consolidates multiple UTXO into one output on the same address.

## ZRC20

### `buildRawZrc20TxWithMeta(params)`

Builds and signs a ZRC20 transfer transaction.

Required token fields:

- `contract`;
- `addressHex`;
- `decimals`.

The builder creates a `transfer(address,uint256)` calldata payload and signs the
ZHC raw transaction locally. It rejects token amounts with more decimal places
than the token supports instead of truncating them.

## ABI Helpers

- `abiMethodId(signature)`
- `abiEncodeUint256(value)`
- `abiEncodeAddress(address)`
- `abiCallData(signature, encodedArgs?)`
- `decodeZrc20TransferData(dataHex)`
- `tokenAmountToBaseUnits(amount, decimals)`

Security invariants:

- `abiEncodeUint256` rejects negative values and values above `2^256 - 1`.
- `abiCallData` requires each encoded argument to be exactly one 32-byte ABI
  word.
- `decodeZrc20TransferData` accepts only exact
  `transfer(address,uint256)` calldata without tail data.

## Policy Constants

- `SATOSHIS_PER_ZHC`
- `ZHC_STANDARD_DUST_SAT`
- `MIN_RECOMMENDED_FEE_SAT`
- `DEFAULT_FEE_RATE_SAT_PER_KB`

`ZHC_STANDARD_DUST_SAT` is `1_000_000` satoshi (`0.01 ZHC`). An output exactly
equal to the threshold is accepted; smaller native outputs are rejected.

## UTXO Spendability

### `filterSpendableZhcUtxos(utxos)`

Synchronously removes explorer rows that are explicitly marked as immature
coinbase or coinstake outputs.

### `filterSpendableZhcUtxosWithRpc(utxos, getTxOut)`

Additionally checks recent outpoints through a caller-supplied `gettxout`
function. Known spent or immature outputs are removed. RPC failure does not
discard otherwise usable explorer data, preserving offline/fallback operation;
the application should still run mempool preflight before broadcast.

## RPC

### `new ZhcRpcClient({ endpoints, timeoutMs, fetchImpl })`

JSON-RPC client with ordered endpoint fallback.

### `client.call(method, params?)`

Calls the first working endpoint. If an endpoint fails, the client tries the
next one.

Typed convenience methods:

- `client.getTxOut(txid, outputIndex, includeMempool?)`
- `client.testMempoolAccept(rawTransactionHex)`
- `client.sendRawTransaction(rawTransactionHex)`

RPC credentials, when needed for a local node, are endpoint options and are
never included in a signed transaction.

## ZeroScan

### `new ZeroscanClient({ baseUrls, timeoutMs, fetchImpl })`

Explorer API client with ordered endpoint fallback.

### `client.getUtxos(address)`

Returns normalized UTXO rows for transaction building.

### `client.broadcastRawTransaction(rawtx)`

Broadcasts a raw transaction through ZeroScan-compatible endpoints.

## Chain Adapters

The package exports adapter placeholders:

- `bitcoin.bitcoinAdapter`
- `qtum.qtumAdapter`
- `evm.evmAdapter`
- `tron.tronAdapter`
- `ton.tonAdapter`

These adapters define the future multichain interface. They intentionally throw
`ChainAdapterNotImplementedError` until each chain is implemented and tested.
