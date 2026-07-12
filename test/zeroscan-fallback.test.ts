import { describe, expect, it } from "vitest";
import { ZeroscanClient } from "../src/chains/zhc/zeroscan.js";

describe("ZeroscanClient fallback", () => {
  it("tries the next endpoint when the first endpoint fails", async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string | URL | Request): Promise<Response> => {
      calls.push(String(url));
      if (calls.length === 1) throw new Error("offline");
      return new Response(
        JSON.stringify([
          {
            txid: "1".repeat(64),
            vout: 0,
            value: 1000,
            scriptPubKey: "76a914" + "2".repeat(40) + "88ac",
            confirmations: 3,
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const client = new ZeroscanClient({
      baseUrls: ["https://bad.example", "https://good.example"],
      fetchImpl: fetchImpl as typeof fetch,
    });

    const utxos = await client.getUtxos("Z...");
    expect(calls).toEqual([
      "https://bad.example/address/Z.../utxo",
      "https://good.example/address/Z.../utxo",
    ]);
    expect(utxos).toHaveLength(1);
    expect(utxos[0]?.transactionId).toBe("1".repeat(64));
  });
});
