import * as bitcoin from "bitcoinjs-lib";
import {
  ZHC_NETWORK,
  addressFromKeyPair,
  buildRawZhcTxWithMeta,
  keyPairFromSecret,
} from "../dist/index.js";

const senderKey = keyPairFromSecret("01".padStart(64, "0"));
const sender = addressFromKeyPair(senderKey);
const scriptPubKey = Buffer.from(
  bitcoin.address.toOutputScript(sender, ZHC_NETWORK),
).toString("hex");

const tx = buildRawZhcTxWithMeta({
  wifOrHex: senderKey.toWIF(),
  fromAddress: sender,
  toAddress: "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi",
  amountZhc: 1,
  feeZhc: 0.1,
  utxos: [
    {
      transactionId:
        "ba25602d59f95af604820152c4f1815d62288a760385d79d23a88ec14c815eba",
      outputIndex: 0,
      value: 110_000_000,
      scriptPubKey,
      confirmations: 10,
    },
  ],
});

console.log({
  rawTxBytes: tx.hex.length / 2,
  selectedOutpoints: tx.selectedOutpoints,
  feeSat: tx.feeSat,
});
