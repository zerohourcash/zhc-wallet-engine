# ZHC Wallet PWA Capability Matrix

This document describes the complete ZHC Wallet product and identifies which
layer owns each capability. `zhc-wallet-engine` contains portable cryptography,
recovery, transaction and preflight code. The PWA owns user interface, local
database, offline assets and product workflows. Wallet WS and other services own
only public-data/realtime/relayer operations; private keys remain local.

## Wallets And Accounts

| Capability | Portable engine | PWA/application layer |
| --- | --- | --- |
| Secure ZHC key generation | Yes | Displays and stores encrypted result |
| BIP39 12/24-word generation | Yes | Import wizard and account discovery |
| Multilingual BIP39 restore | Yes | Balance scan and account selection |
| Legacy 24-word ZHLink restore | Yes | Import UI |
| Encrypted ZHC Core `wallet.dat` recovery | Yes | File picker, selection and IndexedDB save |
| Legacy ZHC Web Wallet keyfile recovery | Yes | File picker and password UI |
| PWA JSON backup encryption/restore | Yes | Account naming and database merge |
| PIN/session management | No | PWA only |
| Account naming and selection | No | PWA only |

`wallet.dat` recovery supports encrypted `mkey`/`ckey` records using derivation
method `0`. Only addresses marked with `purpose=receive` are returned. This
avoids importing the entire unused keypool. Files without issued-address
metadata require a node-assisted recovery workflow and are reported as
unsupported rather than guessed.

## ZHC Transactions And Contracts

| Capability | Portable engine | PWA/application layer |
| --- | --- | --- |
| Native ZHC signing | Yes | Confirmation and broadcast workflow |
| ZRC20 transfer signing | Yes | Token UI and activity refresh |
| Contract call and deployment | Yes | ABI forms and saved profiles |
| `OP_SENDER` gas-free signatures | Yes | Relayer transport |
| UTXO split/reorganization/consolidation | Yes | Automatic scheduling and reservations |
| Fee, dust and maximum-fee guards | Yes | User warnings and MAX button |
| Stake/coinbase maturity filtering | Yes | Explorer/RPC data acquisition |
| `gettxout` verification | Yes | Endpoint selection and cache fallback |
| `callcontract` dry-run | Yes | Human-readable confirmation screen |
| `testmempoolaccept` | Yes | Mandatory send pipeline policy |
| Signed raw transaction broadcast | Yes | Retry, pending state and cache invalidation |
| Transaction error classification | Yes | Localized error presentation |

Builders never broadcast automatically. Applications are expected to build,
decode/show, run contract and mempool preflight, then broadcast the already
signed raw transaction.

## Networks And Assets In The PWA

The current PWA has account and data flows for:

- ZHCASH mainnet and ZRC20/USDZ;
- Bitcoin mainnet and testnet;
- Qtum mainnet and testnet;
- Ethereum mainnet and Sepolia;
- Polygon mainnet;
- BNB Smart Chain mainnet and testnet;
- opBNB mainnet and testnet (`5611`);
- TRON mainnet and Nile;
- Solana mainnet and devnet;
- TON mainnet and testnet;
- Erachain CEP1;
- user-defined EVM networks.

The PWA supports configured native balances, token balances, NFT views,
activity, explorer routing, address creation/import and sends according to each
network adapter. Heavy chain SDKs are lazy-loaded only for imported or selected
chains. The standalone package still exposes non-ZHC chain adapters as explicit
placeholders: copying a UI network list is not equivalent to publishing a safe
signing implementation.

## Product Workflows

These capabilities are real PWA features but remain application/contract
specific rather than part of the generic engine:

- Locked Growth DEX buy/sell/lock flows, qualification status and admin views;
- TestUniswap/contract tools, saved ABI/profiles and deployment workflows;
- DeFi, farming, staking, donations, gifts and airdrops;
- gas-free USDZ service and relayer-assisted transactions;
- offline/direct/public gift cheques and payment routes;
- NFT market and dApp action/browser flows;
- signed wallet chat and realtime events;
- games, on-demand offline game caches and cache deletion;
- music/media session behavior and notifications;
- multiple branded shells and Android packaging.

Contract ABIs and business rules should live in separate audited packages when
they become stable. They must not be silently embedded into a generic signing
engine.

## Connectivity And Offline Behavior

The engine provides ordered JSON-RPC and ZeroScan HTTP fallback and accepts
caller-supplied RPC interfaces. The PWA adds:

- WebSocket realtime subscriptions;
- HTTPS API polling when WebSocket is unavailable;
- multiple HTTPS RPC/explorer endpoints;
- same-origin proxy routing;
- optional `zhp2pproxy`, WSS and WebRTC fallback;
- cached last-known balances/activity;
- service-worker application shell and on-demand offline assets.

Network loss must not block access to locally encrypted accounts. It can block
fresh balances, preflight and broadcast; the PWA queues/retries those operations
without sending private keys to fallback services.

## Security Boundary

- Mnemonics, WIF and decrypted backup keys stay inside the caller process.
- `wallet.dat` and backup passwords are never required by an RPC or explorer.
- Signing builders return raw transactions and do not broadcast implicitly.
- RPC/ZeroScan/P2P transports receive public queries or already-signed data.
- PWA storage, PIN policy, Content Security Policy and service-worker integrity
  remain outside this package and require their own review.
