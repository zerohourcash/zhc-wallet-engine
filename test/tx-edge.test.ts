/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import * as bitcoin from "bitcoinjs-lib";
import { ZHC_NETWORK } from "../src/chains/zhc/network.js";
import {
  addressFromKeyPair,
  buildRawZhcTxWithMeta,
  newRandomKeyPair,
} from "../src/chains/zhc/tx.js";
import type { UtxoEntry } from "../src/chains/zhc/types.js";

function scriptPubKeyFor(address: string): string {
  return Buffer.from(bitcoin.address.toOutputScript(address, ZHC_NETWORK)).toString(
    "hex",
  );
}

describe("ZHC transaction edge cases", () => {
  it("rejects dust-level sends before signing", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    expect(() =>
      buildRawZhcTxWithMeta({
        wifOrHex: kp.toWIF(),
        fromAddress: address,
        toAddress: address,
        amountZhc: 0.00000001,
        utxos: [
          {
            transactionId: "1".repeat(64),
            outputIndex: 0,
            value: 20_000_000,
            scriptPubKey: scriptPubKeyFor(address),
            confirmations: 20,
          },
        ],
      }),
    ).toThrow();
  });

  it("raises fee for many inputs instead of underpaying large transactions", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = Array.from({ length: 500 }, (_, index) => ({
      transactionId: (index + 1).toString(16).padStart(64, "0"),
      outputIndex: 0,
      value: 1_000_000,
      scriptPubKey,
      confirmations: 50,
    }));

    const tx = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 4.4,
      feeZhc: 0.0001,
      utxos,
    });

    expect(tx.selectedOutpoints.length).toBeGreaterThan(100);
    expect(tx.feeSat).toBeGreaterThan(10_000_000);
  });

  it("can reject fragmented spends that exceed an explicit max fee", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = Array.from({ length: 500 }, (_, index) => ({
      transactionId: (index + 1).toString(16).padStart(64, "0"),
      outputIndex: 0,
      value: 1_000_000,
      scriptPubKey,
      confirmations: 50,
    }));

    expect(() =>
      buildRawZhcTxWithMeta({
        wifOrHex: kp.toWIF(),
        fromAddress: address,
        toAddress: address,
        amountZhc: 4.4,
        feeZhc: 0.0001,
        maxFeeZhc: 0.1,
        utxos,
      }),
    ).toThrow(/exceeds maxFeeZhc/);
  });

  it("ignores immature coinstake-like outputs and uses mature alternatives", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const tx = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 1,
      utxos: [
        {
          transactionId: "a".repeat(64),
          outputIndex: 0,
          value: 200_000_000,
          scriptPubKey,
          confirmations: 1,
          isStake: true,
        },
        {
          transactionId: "b".repeat(64),
          outputIndex: 0,
          value: 200_000_000,
          scriptPubKey,
          confirmations: 600,
        },
      ],
    });

    expect(tx.selectedOutpoints).toEqual([`${"b".repeat(64)}:0`]);
  });

  it("rejects bad scriptPubKey instead of signing unknown scripts", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    expect(() =>
      buildRawZhcTxWithMeta({
        wifOrHex: kp.toWIF(),
        fromAddress: address,
        toAddress: address,
        amountZhc: 1,
        utxos: [
          {
            transactionId: "1".repeat(64),
            outputIndex: 0,
            value: 200_000_000,
            scriptPubKey: "deadbeef",
            confirmations: 20,
          },
        ],
      }),
    ).toThrow(/No mature spendable/);
  });
});
