# Audit Notes

This file separates signing functions from pure builders/readers.

## Functions That Use Private Keys

These functions sign data and must receive private keys only from trusted local
storage or user input:

- `keyPairFromSecret(secret)`
- `signGasFreeSenderSighash(wifOrHex, sighashHex)`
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
- `ZhcRpcClient.call`
- `ZeroscanClient.getUtxos`

## Broadcast Functions

- `ZeroscanClient.broadcastRawTransaction(rawtx)`

Broadcast functions never need a private key if raw transaction hex is already
signed.

## Private Key Storage

This package does not store private keys or seed phrases. Storage, encryption,
PIN handling and backup UX belong to the embedding application.

The package does not intentionally log key material, cache user private keys, or
include supplied secret strings in thrown error messages. It keeps only a lazy
`ECPair` factory singleton, which contains curve helpers and no user key.

## Fee, Dust and UTXO Safety Notes

- Native ZHC outputs below `ZHC_STANDARD_DUST_SAT` are rejected before signing.
- Fee is calculated as the maximum of the recommended floor, explicit user fee
  and byte-size estimate.
- `maxFeeZhc` can be supplied to transaction builders to reject excessive fees
  from highly fragmented UTXO sets.
- Unknown script types, malformed outpoints and immature coinbase/coinstake-like
  UTXO are filtered before signing.

Applications should still run `testmempoolaccept` or an equivalent preflight
when an RPC endpoint is available.

## ABI/ZRC20 Safety Notes

- `abiEncodeUint256` rejects negative values and values larger than `2^256 - 1`.
- `abiCallData` accepts only exact 32-byte encoded argument words.
- `tokenAmountToBaseUnits` rejects extra decimal precision instead of truncating
  silently.
- `decodeZrc20TransferData` verifies the `transfer(address,uint256)` selector,
  recipient word, amount word and absence of unexpected tail data.

For high-value transactions, decode calldata with an independent implementation
before signing.
