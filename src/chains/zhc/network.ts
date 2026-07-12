import type { Network } from "bitcoinjs-lib";

/** Параметры сети ZHC, как в Titan / zhcjs */
export const ZHC_NETWORK: Network = {
  messagePrefix: "\x18ZHC Signed Message:\n",
  bech32: "",
  bip32: { public: 0x0488b21e, private: 0x0488ade4 },
  pubKeyHash: 0x50,
  scriptHash: 0x10,
  wif: 0x80,
};
