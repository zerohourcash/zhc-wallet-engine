# Threat Model

`zhc-wallet-engine` signs transactions locally. The main security boundary is
the application that supplies private keys, UTXO and broadcast endpoints.

## Assets

- ZHC private keys and BIP39 mnemonics.
- `wallet.dat`, legacy keyfile and PWA backup passwords and plaintext rows.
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
- Local parsing/decryption of supported wallet recovery formats.
- Authentication of PWA encrypted backup ciphertext before decryption.

## Out of Scope

- Browser storage encryption.
- PWA UI security.
- Server relayer security.
- Exchange, DEX or liquidity logic.
- Protection after a private key or seed phrase is compromised.
- Strong side-channel resistance against a compromised JavaScript runtime. The
  package avoids intentional secret logging/storage, but applications must treat
  hostile browsers, extensions and debuggers as key-compromise scenarios.

## Main Risks

### Malicious or broken UTXO source

An explorer can return bad UTXO. The engine filters malformed txids, invalid
vouts, unknown scripts and immature coinbase/coinstake-like rows. Apps should
still run `testmempoolaccept` or equivalent preflight before broadcast.

### Fee underpayment

The engine applies a minimum ZHC fee and raises fee for large input sets by
estimated transaction size.

Current policy constants:

- `ZHC_STANDARD_DUST_SAT = 1_000_000` satoshi (`0.01 ZHC`).
- `MIN_RECOMMENDED_FEE_SAT = 10_000_000` satoshi (`0.1 ZHC`).
- `DEFAULT_FEE_RATE_SAT_PER_KB = 400_000` satoshi per kilobyte.

The fee formula is:

```text
byteFee = ceil(estimatedBytes * DEFAULT_FEE_RATE_SAT_PER_KB / 1000)
fee = max(MIN_RECOMMENDED_FEE_SAT, userFeeZhc, byteFee)
```

Applications can pass `maxFeeZhc` to signing builders to reject transactions
that would overpay because of extremely fragmented UTXO.

### Dust outputs

Native ZHC sends below the standard output threshold are rejected before signing.

### RPC endpoint failure

RPC and ZeroScan clients try configured endpoints in order. Applications should
provide more than one endpoint in production.

Endpoints can rate-limit, hang or return inconsistent data. Production
integrations should use short timeouts, ordered fallback, temporary cooldowns for
failing endpoints and mempool preflight where available.

Explorer and RPC access also exposes address-query patterns. For better privacy,
applications should prefer their own nodes/proxies, batch requests where
possible and avoid querying every address on every screen render.

### Private key exposure

The engine accepts private keys only as function input. It does not store keys.
Embedding apps must keep keys encrypted and local.

The engine does not intentionally log keys, include supplied key material in
error messages, or keep private keys in module-level caches. The only module
singleton is the lazy `ECPair` factory, which stores no user key.

Fresh wallet generation uses WebCrypto and stops with an error if secure random
bytes are unavailable or repeatedly invalid. Manual entropy is accepted only
through an explicit option and requires at least 1024 characters. Applications
must avoid logs, analytics, crash reports and remote APIs in every entropy,
mnemonic and private-key flow.

### Malicious wallet or backup files

Imported files are attacker-controlled binary/text input. The engine bounds
`wallet.dat` size, individual scanned records, password length and Core KDF
iterations. Backup JSON size and row count are also bounded. Compatible
`wallet.dat` recovery requires encrypted master/key records and issued receive
metadata, then verifies every decrypted private key against its stored public
key before returning WIF.

The Berkeley DB recovery path is a compatibility scanner, not a general BDB
database implementation. Unsupported layouts fail closed. Applications should
parse files in a worker when possible so large-but-valid inputs cannot block UI.

PWA backup v1 uses PBKDF2-SHA256 with 10,000 iterations for compatibility with
existing backups. This is not a strong modern password-hardening cost. Users
must choose a high-entropy backup password and applications should migrate to a
new version with a memory-hard KDF before treating exported files as long-term
cold storage. HMAC authentication detects wrong passwords and modified
ciphertext before AES decryption.

### ABI and ZRC20 calldata mistakes

Incorrect ABI encoding can transfer the wrong amount or send to the wrong
address. The engine validates `uint256` bounds, 32-byte ABI argument words,
contract address length and ZRC20 transfer calldata shape. Applications should
still decode generated calldata and show selector, recipient and amount to the
user before signing/broadcast.

### Multichain expansion

Non-ZHC adapters must not share mutable signing state with ZHC. Shared BIP39
mnemonics require chain-specific derivation paths, address encoders, fee models
and broadcast clients. A failure in one adapter must not alter UTXO selection,
fee policy or key handling in another adapter.

## Recommended Application Checks

Before broadcasting:

1. Build raw transaction locally.
2. Decode raw transaction and show recipient, amount, fee and selected inputs.
3. For contract/ZRC20 calls, decode calldata and verify selector, recipient,
   amount and absence of unexpected tail data.
4. Run mempool preflight when available.
5. Broadcast through at least two fallback channels if needed.
6. Store selected outpoints temporarily until the next block.
