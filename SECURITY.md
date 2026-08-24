# Security Policy

This repository contains wallet engine code and test fixtures only.

Do not commit:

- real private keys;
- seed phrases used with live balances;
- `wallet.dat` files, exported wallet backups, or legacy keyfiles;
- wallet passwords or decrypted backup contents;
- admin or relayer keys;
- RPC credentials;
- production deployment configs;
- user data or telemetry dumps.

The engine is designed for local signing. Private keys and BIP39 seed phrases
must remain on the user device or inside the application that embeds this
library.

Wallet imports and backup decryption must be performed locally. Applications
embedding the engine must not upload wallet files, passwords, recovered keys,
or decrypted backup data to an API, analytics service, or crash reporter.

The `wallet.dat` compatibility scanner accepts untrusted binary input and
therefore applies file, record, password, and KDF iteration limits. Browser
applications should still run large imports in a dedicated Web Worker so a
malformed file cannot freeze the interface. The backup-v1 format is retained
for compatibility with existing PWA exports; new formats should use a
memory-hard password KDF and authenticated encryption while keeping a migration
path for existing users.

If a device or private key is compromised, move funds to a fresh wallet
generated from uncompromised keys.

To report a vulnerability, open a private security advisory on GitHub or contact
the ZHCASH maintainers through the official project channels.
