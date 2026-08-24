# Changelog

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
