# Security Policy

This repository contains wallet engine code and test fixtures only.

Do not commit:

- real private keys;
- seed phrases used with live balances;
- admin or relayer keys;
- RPC credentials;
- production deployment configs;
- user data or telemetry dumps.

The engine is designed for local signing. Private keys and BIP39 seed phrases
must remain on the user device or inside the application that embeds this
library.

If a device or private key is compromised, move funds to a fresh wallet
generated from uncompromised keys.

To report a vulnerability, open a private security advisory on GitHub or contact
the ZHCASH maintainers through the official project channels.
