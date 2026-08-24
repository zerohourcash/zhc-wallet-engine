# Architecture

`zhc-wallet-engine` is split into small, auditable modules.

## Layers

- `chains/zhc/network` - ZHC network constants for bitcoinjs-compatible address and WIF
  handling.
- `chains/zhc/mnemonic` - BIP39 and legacy ZHLink generation/restore.
- `chains/zhc/secureEntropy`, `manualEntropy`, `secureRandom` - fail-closed
  entropy and private-key generation.
- `chains/zhc/tx` - raw transaction builder for ZHC, ZRC20 transfers, contract calls and
  contract creation.
- `chains/zhc/utxoSpendability` - filters immature coinbase/coinstake-like outputs
  and optionally verifies recent outpoints through caller-supplied RPC.
- `chains/zhc/rpc` - JSON-RPC fallback client.
- `chains/zhc/zeroscan` - explorer API fallback client.
- `chains/types` - chain adapter interfaces.
- `chains/bitcoin`, `chains/qtum`, `chains/evm`, `chains/tron`, `chains/ton` -
  typed adapter placeholders.

## Public Entry Point

`src/index.ts` exports the ZHC API at the top level for convenience and also
exports namespaced chain modules:

```ts
import { buildRawZhcTxWithMeta, zhc, bitcoin } from "@zerohourcash/zhc-wallet-engine";
```

The non-ZHC namespaces currently expose adapter placeholders only. They are not
production send engines yet.

## Non-Goals

- No React components.
- No PWA service worker.
- No app branding.
- No music or Easter eggs.
- No production keys.
- No relayer server implementation.

Applications should keep UI, storage and product-specific flows outside this
engine.
