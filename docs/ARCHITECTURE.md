# Architecture

`zhc-wallet-engine` is split into small, auditable modules.

## Layers

- `network` - ZHC network constants for bitcoinjs-compatible address and WIF
  handling.
- `mnemonic` - BIP39-only ZHC derivation.
- `tx` - raw transaction builder for ZHC, ZRC20 transfers, contract calls and
  contract creation.
- `utxoSpendability` - filters immature coinbase/coinstake-like outputs before
  signing.
- `rpc` - JSON-RPC fallback client.
- `zeroscan` - explorer API fallback client.

## Non-Goals

- No React components.
- No PWA service worker.
- No app branding.
- No music or Easter eggs.
- No production keys.
- No relayer server implementation.

Applications should keep UI, storage and product-specific flows outside this
engine.
