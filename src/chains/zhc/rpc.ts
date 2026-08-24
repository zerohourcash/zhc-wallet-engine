export interface ZhcRpcEndpoint {
  url: string;
  username?: string;
  password?: string;
}

export interface ZhcRpcClientOptions {
  endpoints?: Array<string | ZhcRpcEndpoint>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ZhcRpcCaller {
  call<T = unknown>(method: string, params?: unknown[]): Promise<T>;
}

export interface ZhcRpcTxOut {
  bestblock?: string;
  confirmations?: number;
  value?: number;
  coinbase?: boolean;
  scriptPubKey?: Record<string, unknown>;
}

export interface ZhcMempoolAcceptResult {
  txid?: string;
  allowed: boolean;
  "reject-reason"?: string;
  rejectReason?: string;
  vsize?: number;
  fees?: Record<string, unknown>;
}

export class ZhcRpcError extends Error {
  constructor(
    message: string,
    public readonly endpoint?: string,
    public readonly method?: string,
    public readonly causeValue?: unknown,
  ) {
    super(message);
    this.name = "ZhcRpcError";
  }
}

function normalizeEndpoint(endpoint: string | ZhcRpcEndpoint): ZhcRpcEndpoint {
  return typeof endpoint === "string" ? { url: endpoint } : endpoint;
}

export class ZhcRpcClient {
  private readonly endpoints: ZhcRpcEndpoint[];
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ZhcRpcClientOptions = {}) {
    this.endpoints = (options.endpoints ?? ["https://rpc.zeroscan.st"]).map(
      normalizeEndpoint,
    );
    if (this.endpoints.length === 0) {
      throw new Error("At least one RPC endpoint is required.");
    }
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async call<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
    const errors: unknown[] = [];
    for (const endpoint of this.endpoints) {
      try {
        return await this.callEndpoint<T>(endpoint, method, params);
      } catch (error) {
        errors.push(error);
      }
    }
    throw new ZhcRpcError(
      `All RPC endpoints failed for ${method}.`,
      undefined,
      method,
      errors,
    );
  }

  async getTxOut(
    txid: string,
    outputIndex: number,
    includeMempool = true,
  ): Promise<ZhcRpcTxOut | null> {
    return this.call<ZhcRpcTxOut | null>("gettxout", [
      txid,
      outputIndex,
      includeMempool,
    ]);
  }

  async testMempoolAccept(
    rawTransactionHex: string,
  ): Promise<ZhcMempoolAcceptResult> {
    const results = await this.call<ZhcMempoolAcceptResult[]>(
      "testmempoolaccept",
      [[rawTransactionHex]],
    );
    if (!Array.isArray(results) || !results[0]) {
      throw new ZhcRpcError(
        "RPC testmempoolaccept returned an invalid result.",
        undefined,
        "testmempoolaccept",
        results,
      );
    }
    return results[0];
  }

  async sendRawTransaction(rawTransactionHex: string): Promise<string> {
    return this.call<string>("sendrawtransaction", [rawTransactionHex]);
  }

  private async callEndpoint<T>(
    endpoint: ZhcRpcEndpoint,
    method: string,
    params: unknown[],
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "application/json",
      };
      if (endpoint.username || endpoint.password) {
        const token = Buffer.from(
          `${endpoint.username ?? ""}:${endpoint.password ?? ""}`,
        ).toString("base64");
        headers.authorization = `Basic ${token}`;
      }
      const response = await this.fetchImpl(endpoint.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method,
          params,
        }),
        signal: controller.signal,
      });
      const text = await response.text();
      let payload: { result?: T; error?: { message?: string; code?: number } };
      try {
        payload = JSON.parse(text);
      } catch {
        throw new ZhcRpcError(
          `RPC returned non-JSON response: ${text.slice(0, 200)}`,
          endpoint.url,
          method,
        );
      }
      if (!response.ok || payload.error) {
        throw new ZhcRpcError(
          payload.error?.message || `RPC HTTP ${response.status}`,
          endpoint.url,
          method,
          payload.error ?? text,
        );
      }
      return payload.result as T;
    } finally {
      clearTimeout(timer);
    }
  }
}
