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

## Functions That Do Not Sign

These functions are pure helpers or network readers:

- `abiMethodId`
- `abiEncodeUint256`
- `abiEncodeAddress`
- `abiCallData`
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
