import type { UtxoEntry } from "./types.js";

export interface ZeroscanClientOptions {
  baseUrls?: string[];
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class ZeroscanClient {
  private readonly baseUrls: string[];
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ZeroscanClientOptions = {}) {
    this.baseUrls = options.baseUrls ?? ["https://ws.zeroscan.st", "https://ws.zeroscan.io"];
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async getUtxos(address: string): Promise<UtxoEntry[]> {
    const data = await this.getAny<unknown>(`/address/${encodeURIComponent(address)}/utxo`);
    if (!Array.isArray(data)) return [];
    return data.flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const item = row as Record<string, unknown>;
      const txid = String(item.txid ?? item.transactionId ?? "");
      const vout = Number(item.vout ?? item.outputIndex);
      const value = Number(item.valueSat ?? item.value ?? 0);
      if (!/^[0-9a-f]{64}$/i.test(txid) || !Number.isInteger(vout)) return [];
      return [{
        transactionId: txid,
        outputIndex: vout,
        value,
        scriptPubKey: typeof item.scriptPubKey === "string" ? item.scriptPubKey : undefined,
        confirmations: Number(item.confirmations ?? 0),
      }];
    });
  }

  async broadcastRawTransaction(rawtx: string): Promise<unknown> {
    return this.postAny("/tx/send", { rawtx });
  }

  private async getAny<T>(path: string): Promise<T> {
    return this.requestAny<T>("GET", path);
  }

  private async postAny<T>(path: string, body: unknown): Promise<T> {
    return this.requestAny<T>("POST", path, body);
  }

  private async requestAny<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const errors: unknown[] = [];
    for (const base of this.baseUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const response = await this.fetchImpl(`${base.replace(/\/+$/, "")}${path}`, {
          method,
          headers: { accept: "application/json", "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
        const text = await response.text();
        const data = text ? JSON.parse(text) : null;
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
        return data as T;
      } catch (error) {
        errors.push(error);
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error(`All ZeroScan endpoints failed: ${errors.map(String).join("; ")}`);
  }
}
