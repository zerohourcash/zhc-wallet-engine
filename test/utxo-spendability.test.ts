import { describe, expect, it, vi } from "vitest";
import type { UtxoEntry } from "../src/chains/zhc/types.js";
import {
  filterSpendableZhcUtxosWithRpc,
  isImmatureCoinbaseLikeUtxo,
} from "../src/chains/zhc/utxoSpendability.js";

const scriptPubKey = "76a914".padEnd(46, "0") + "88ac";

function utxo(
  txidCharacter: string,
  fields: Partial<UtxoEntry> = {},
): UtxoEntry {
  return {
    transactionId: txidCharacter.repeat(64),
    outputIndex: 0,
    value: 100_000_000,
    scriptPubKey,
    confirmations: 10,
    ...fields,
  };
}

describe("ZHC UTXO spendability with RPC verification", () => {
  it("detects immature coinbase/stake-like explorer UTXOs", () => {
    expect(isImmatureCoinbaseLikeUtxo(utxo("1", { isStake: true }))).toBe(true);
    expect(isImmatureCoinbaseLikeUtxo(utxo("1", { coinbase: true }))).toBe(
      true,
    );
    expect(
      isImmatureCoinbaseLikeUtxo(
        utxo("1", { type: "generated coinstake reward" }),
      ),
    ).toBe(true);
    expect(
      isImmatureCoinbaseLikeUtxo(
        utxo("1", { coinbase: true, confirmations: 501 }),
      ),
    ).toBe(false);
  });

  it("filters RPC coinbase and spent outputs while keeping normal UTXOs", async () => {
    const getTxOut = vi.fn(
      async (txid: string): Promise<Record<string, unknown> | null> => {
        if (txid.startsWith("a".repeat(8))) return { coinbase: true };
        if (txid.startsWith("b".repeat(8))) return { coinbase: false };
        return null;
      },
    );
    const spendable = await filterSpendableZhcUtxosWithRpc(
      [
        utxo("a", { confirmations: 12 }),
        utxo("b", { confirmations: 12 }),
        utxo("c", { confirmations: 0 }),
        utxo("d", { coinbase: true, confirmations: 600 }),
      ],
      getTxOut,
    );

    expect(spendable.map((row) => row.transactionId[0])).toEqual(["b", "d"]);
    expect(getTxOut).toHaveBeenCalledWith("a".repeat(64), 0, true);
  });

  it("keeps explorer UTXOs when RPC is temporarily unavailable", async () => {
    const spendable = await filterSpendableZhcUtxosWithRpc(
      [utxo("e", { confirmations: 2 })],
      async () => {
        throw new Error("offline");
      },
    );
    expect(spendable).toHaveLength(1);
  });
});
