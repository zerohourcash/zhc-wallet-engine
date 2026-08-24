# Multichain Plan

It makes sense to support other blockchains, but not by mixing every network
into the ZHC raw transaction module.

## Recommended Model

Use adapters from `src/chains/types.ts`:

```ts
interface WalletChainAdapter {
  id: string;
  createAddress(seed: string, index: number): unknown;
  getBalance(address: string): Promise<unknown>;
  buildTransfer(input: unknown): Promise<unknown>;
  broadcast(rawTx: string): Promise<unknown>;
}
```

## Priority

1. ZHC - current core.
2. Bitcoin - UTXO model close to ZHC.
3. Qtum - UTXO + EVM-like contract model, close to ZHC.
4. EVM chains - Ethereum, BSC, Polygon through a separate account/nonce/gas
   adapter.
5. TRON and TON - separate adapters because address formats, signing and API
   models differ.
6. Solana - separate adapter; it is not compatible with Bitcoin or EVM signing.
7. Monero - separate privacy-focused adapter; heavier and should not be bundled
   by default.

## Current Repository Layout

```text
src/chains/zhc      # implemented
src/chains/bitcoin  # typed placeholder
src/chains/qtum     # typed placeholder
src/chains/evm      # typed placeholder
src/chains/tron     # typed placeholder
src/chains/ton      # typed placeholder
```

The placeholders intentionally throw `ChainAdapterNotImplementedError`. This is
safer than exposing incomplete transaction logic.

The package exports the PWA `WalletChainId` identifiers and native-fee reserve
values for send/MAX preflight. Those policy values are not signing adapters.
The production PWA currently lazy-loads its tested Bitcoin, Qtum, EVM, TRON,
Solana, TON and Erachain implementations; they must be extracted with their own
fixtures and live-network test matrices before the placeholders can be removed.

## Rule

The default bundle should stay light. Heavy chain adapters should be optional
imports so browser wallets do not pay for code they do not use.

## Security Rules

- Each chain adapter owns its derivation path, address codec, fee model,
  transaction serialization and broadcast client.
- No adapter may reuse mutable signing state from another adapter.
- Shared BIP39 mnemonics are allowed only through explicit per-chain derivation.
- Account-based chains must not share nonce/gas state with UTXO chains.
- UTXO filters for ZHC/Bitcoin/Qtum must stay chain-specific because maturity,
  script policy and dust rules can differ.
- Placeholder adapters must throw until signing, tests and threat-model notes
  exist for that chain.
