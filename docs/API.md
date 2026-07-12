# API Reference

This document lists the public API exported from `@zerohourcash/zhc-wallet-engine`.

## Top-Level Imports

```ts
import {
  generateBip39ZhcWallet,
  deriveBip39ZhcWallet,
  buildRawZhcTxWithMeta,
  buildRawZrc20TxWithMeta,
  ZhcRpcClient,
  ZeroscanClient,
} from "@zerohourcash/zhc-wallet-engine";
```

## Wallets

### `generateBip39ZhcWallet(wordCount?, derivationPath?)`

Creates a local ZHC wallet from a fresh BIP39 mnemonic.

- `wordCount`: `12` or `24`, default `12`.
- `derivationPath`: default `m/44'/0'/0'/0/0`.

Returns address, WIF private key, mnemonic words and derivation path.

### `deriveBip39ZhcWallet(mnemonic, derivationPath?)`

Restores a ZHC wallet from a standard English BIP39 phrase.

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

## RPC

### `new ZhcRpcClient({ endpoints, timeoutMs, fetchImpl })`

JSON-RPC client with ordered endpoint fallback.

### `client.call(method, params?)`

Calls the first working endpoint. If an endpoint fails, the client tries the
next one.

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
