import { describe, expect, it } from "vitest";
import { ZhcRpcClient } from "../src/chains/zhc/rpc.js";

describe("ZhcRpcClient fallback", () => {
  it("tries the next endpoint when the first endpoint fails", async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string | URL | Request): Promise<Response> => {
      calls.push(String(url));
      if (calls.length === 1) throw new Error("network down");
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: 123 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const client = new ZhcRpcClient({
      endpoints: ["https://bad.example", "https://good.example"],
      fetchImpl: fetchImpl as typeof fetch,
    });

    await expect(client.call("getblockcount")).resolves.toBe(123);
    expect(calls).toEqual(["https://bad.example", "https://good.example"]);
  });

  it("surfaces JSON-RPC errors with endpoint context", async () => {
    const client = new ZhcRpcClient({
      endpoints: ["https://bad.example"],
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            error: { code: -32601, message: "Method not allowed" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        )) as typeof fetch,
    });

    await expect(client.call("badmethod")).rejects.toThrow(/All RPC endpoints failed/);
  });

  it("provides typed UTXO, dry-run and broadcast helpers", async () => {
    const methods: string[] = [];
    const client = new ZhcRpcClient({
      endpoints: ["https://rpc.example"],
      fetchImpl: (async (_url, init) => {
        const request = JSON.parse(String(init?.body)) as {
          method: string;
          params: unknown[];
        };
        methods.push(request.method);
        const result =
          request.method === "gettxout"
            ? { confirmations: 12, coinbase: false }
            : request.method === "testmempoolaccept"
              ? [{ txid: "a".repeat(64), allowed: true }]
              : "b".repeat(64);
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }) as typeof fetch,
    });

    await expect(client.getTxOut("a".repeat(64), 0)).resolves.toMatchObject({
      confirmations: 12,
      coinbase: false,
    });
    await expect(client.testMempoolAccept("00")).resolves.toMatchObject({
      allowed: true,
    });
    await expect(client.sendRawTransaction("00")).resolves.toBe(
      "b".repeat(64),
    );
    expect(methods).toEqual([
      "gettxout",
      "testmempoolaccept",
      "sendrawtransaction",
    ]);
  });
});
