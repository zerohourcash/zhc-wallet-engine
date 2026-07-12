# ZHC Wallet Engine

[![test](https://github.com/zerohourcash/zhc-wallet-engine/actions/workflows/test.yml/badge.svg)](https://github.com/zerohourcash/zhc-wallet-engine/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/@zerohourcash/zhc-wallet-engine.svg)](https://www.npmjs.com/package/@zerohourcash/zhc-wallet-engine)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Frontend-free TypeScript engine for ZHC Wallet.

This repository contains the reusable wallet core only. It does not include the
PWA interface, branding, music, Easter eggs, application screens, production
secrets, relayer private keys, or server-only business logic.

## What Is Included

- ZHC network constants.
- ZHC private key / WIF helpers.
- BIP39 ZHC wallet generation and restore.
- ZHC address validation.
- Raw ZHC transaction builder.
- UTXO selection, split and consolidation helpers.
- Dust, fee and optional `maxFeeZhc` guards for fragmented UTXO sets.
- ZRC20 transfer transaction builder.
- ABI helpers for contract calls.
- ZRC20 calldata decoder for independent UI/preflight checks.
- Gas-free sender signature helper.
- JSON-RPC client with endpoint fallback.
- ZeroScan client with endpoint fallback.
- Multichain adapter layout:
  - `src/chains/zhc`
  - `src/chains/bitcoin`
  - `src/chains/qtum`
  - `src/chains/evm`
  - `src/chains/tron`
  - `src/chains/ton`

## Install

```bash
npm install @zerohourcash/zhc-wallet-engine
```

## Basic Usage

```ts
import {
  generateBip39ZhcWallet,
  buildRawZhcTxWithMeta,
  ZeroscanClient,
} from "@zerohourcash/zhc-wallet-engine";

const wallet = generateBip39ZhcWallet(12);
console.log(wallet.address);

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

## Security

Never commit real private keys, seed phrases, production relayer keys, API
tokens, or server-only credentials. See [`SECURITY.md`](SECURITY.md).

The engine does not store keys, does not broadcast from signing builders and
does not intentionally log or echo private key material in errors. Applications
should still decode raw transactions/calldata and run mempool preflight before
broadcast.
