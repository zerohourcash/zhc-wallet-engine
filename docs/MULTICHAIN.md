# Multichain Plan

It makes sense to support other blockchains, but not by mixing every network
into the ZHC raw transaction module.

## Recommended Model

Use adapters:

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

## Rule

The default bundle should stay light. Heavy chain adapters should be optional
imports so browser wallets do not pay for code they do not use.
