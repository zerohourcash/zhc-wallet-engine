# Threat Model

`zhc-wallet-engine` signs transactions locally. The main security boundary is
the application that supplies private keys, UTXO and broadcast endpoints.

## Assets

- ZHC private keys and BIP39 mnemonics.
- Raw transaction signing flow.
- UTXO selection and fee logic.
- Contract call data and ZRC20 transfer data.

## In Scope

- Correct address derivation.
- Correct raw transaction serialization.
- Avoiding unknown script types.
- Avoiding immature coinbase/coinstake-like UTXO.
- Avoiding dust-level standard outputs.
- RPC/ZeroScan endpoint fallback without exposing keys.

## Out of Scope

- Browser storage encryption.
- PWA UI security.
- Server relayer security.
- Exchange, DEX or liquidity logic.
- Protection after a private key or seed phrase is compromised.

## Main Risks

### Malicious or broken UTXO source

An explorer can return bad UTXO. The engine filters malformed txids, invalid
vouts, unknown scripts and immature coinbase/coinstake-like rows. Apps should
still run `testmempoolaccept` or equivalent preflight before broadcast.

### Fee underpayment

The engine applies a minimum ZHC fee and raises fee for large input sets by
estimated transaction size.

### Dust outputs

Native ZHC sends below the standard output threshold are rejected before signing.

### RPC endpoint failure

RPC and ZeroScan clients try configured endpoints in order. Applications should
provide more than one endpoint in production.

### Private key exposure

The engine accepts private keys only as function input. It does not store keys.
Embedding apps must keep keys encrypted and local.

## Recommended Application Checks

Before broadcasting:

1. Build raw transaction locally.
2. Decode raw transaction and show recipient, amount, fee and selected inputs.
3. Run mempool preflight when available.
4. Broadcast through at least two fallback channels if needed.
5. Store selected outpoints temporarily until the next block.
