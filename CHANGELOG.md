# Changelog

## 0.3.0 - 2026-08-24

- Added local encrypted ZHCASH Core/Qt `wallet.dat` recovery for issued receive
  addresses, with malformed-file, size and KDF-work limits.
- Added legacy ZHC Web Wallet/Qtum keyfile recovery through WebCrypto.
- Added authenticated PWA-compatible wallet secret and JSON backup encryption.
- Added ZHC ownership-message signing and verification.
- Added PWA-compatible send/MAX and native-gas reserve preflight.
- Added transport-neutral contract dry-run and ZRC20 balance preflight.
- Added transaction-error classification and a complete PWA/engine capability
  matrix.
- Documented the mandatory validate, dry-run, sign, inspect,
  `testmempoolaccept`, broadcast and confirmation sequence.
- Documented rejection-specific UTXO replacement, quarantine and safe retry
  rules, including ambiguous broadcast outcomes.
- Added a concise ZHCASH functionality summary to the main README.

## 0.2.0 - 2026-08-24

- Aligned the reusable ZHC transaction engine with the current ZHC Wallet.
- Raised the native-output dust policy to the node-standard `0.01 ZHC` while
  allowing an output exactly at the threshold.
- Added explicit node-compatible pushdata for contract call/create scripts and
  contract-first output ordering.
- Added fail-closed WebCrypto entropy, deterministic manual entropy and secure
  secp256k1 private-key generation.
- Added multilingual BIP39 restore and current/legacy 24-word ZHLink support.
- Added optional RPC-assisted UTXO spendability checks.
- Added typed `gettxout`, `testmempoolaccept` and `sendrawtransaction` RPC
  helpers.
- Updated production dependencies to the versions used by the current PWA and
  updated the test toolchain with a clean dependency audit.

## 0.1.0

- Initial standalone ZHC wallet engine extraction.
