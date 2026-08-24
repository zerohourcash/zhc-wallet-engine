import { normalizeEvmGasLimit } from "./evmGasSettings.js";
import { ZhcRpcClient, type ZhcRpcCaller } from "./rpc.js";

export interface ZhcContractPreflightParams {
  contractAddressHex: string;
  dataHex: string;
  senderAddress: string;
  gasLimit?: number | string;
  expectTruthyOutput?: boolean;
}

export interface ZhcContractPreflightResult {
  ok: boolean;
  reason: string;
  excepted?: string;
  exceptedMessage?: string;
  output?: string;
  gasUsed?: number;
  panicCode?: string;
  raw?: unknown;
}

function normalizeHex(value: string): string {
  return value.trim().replace(/^0x/iu, "").replace(/\s+/gu, "").toLowerCase();
}

function executionResult(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const root = raw as Record<string, unknown>;
  return root.executionResult && typeof root.executionResult === "object"
    ? (root.executionResult as Record<string, unknown>)
    : root;
}

function decodePanicCode(output: string | undefined): string | undefined {
  const normalized = normalizeHex(output ?? "");
  if (!normalized.startsWith("4e487b71") || normalized.length < 72) {
    return undefined;
  }
  try {
    const code = BigInt(`0x${normalized.slice(8, 72)}`);
    return `0x${code.toString(16).padStart(2, "0")}`;
  } catch {
    return undefined;
  }
}

function panicDescription(code: string | undefined): string {
  const descriptions: Record<string, string> = {
    "0x01": "Contract assertion failed.",
    "0x11": "Contract arithmetic overflow or underflow.",
    "0x12": "Contract division by zero.",
    "0x21": "Contract enum conversion is invalid.",
    "0x31": "Contract attempted to pop an empty array.",
    "0x32": "Contract array index is out of bounds.",
    "0x41": "Contract requested too much memory.",
    "0x51": "Contract called an uninitialized internal function.",
  };
  return code ? descriptions[code] ?? `Contract panic ${code}.` : "Contract panic.";
}

function isZeroWord(output: string | undefined): boolean {
  const normalized = normalizeHex(output ?? "");
  return normalized.length === 64 && /^0+$/u.test(normalized);
}

export function summarizeZhcContractPreflight(
  raw: unknown,
): ZhcContractPreflightResult {
  const execution = executionResult(raw);
  const excepted = String(execution.excepted ?? "");
  const exceptedMessage = String(execution.exceptedMessage ?? "").trim();
  const output = typeof execution.output === "string" ? execution.output : "";
  const gasUsed = Number(execution.gasUsed);
  const panicCode = decodePanicCode(output);

  if (excepted && excepted.toLowerCase() !== "none") {
    const gasLimit = Number(
      execution.gasLimit ?? execution.gas_limit ?? execution.gasForDeposit,
    );
    const baseReason = panicCode
      ? panicDescription(panicCode)
      : exceptedMessage ||
        (excepted.toLowerCase().includes("outofgas")
          ? "Contract gas limit was insufficient."
          : `Contract dry-run failed: ${excepted}.`);
    return {
      ok: false,
      reason:
        Number.isFinite(gasLimit) && Number.isFinite(gasUsed) && gasUsed >= gasLimit
          ? `${baseReason} Gas used ${gasUsed} reached limit ${gasLimit}.`
          : baseReason,
      excepted,
      exceptedMessage,
      output,
      gasUsed: Number.isFinite(gasUsed) ? gasUsed : undefined,
      panicCode,
      raw,
    };
  }

  return {
    ok: true,
    reason: "Contract dry-run passed.",
    excepted: excepted || "None",
    exceptedMessage,
    output,
    gasUsed: Number.isFinite(gasUsed) ? gasUsed : undefined,
    raw,
  };
}

export function requireTruthyContractOutput(
  result: ZhcContractPreflightResult,
): ZhcContractPreflightResult {
  return result.ok && isZeroWord(result.output)
    ? {
        ...result,
        ok: false,
        reason: "Contract dry-run returned false.",
      }
    : result;
}

export async function runZhcContractCallPreflight(
  params: ZhcContractPreflightParams,
  rpc: ZhcRpcCaller = new ZhcRpcClient(),
): Promise<ZhcContractPreflightResult> {
  const contractAddressHex = normalizeHex(params.contractAddressHex);
  const dataHex = normalizeHex(params.dataHex);
  if (!/^[0-9a-f]{40}$/u.test(contractAddressHex)) {
    return { ok: false, reason: "Contract address must be 20-byte hex." };
  }
  if (!/^[0-9a-f]*$/u.test(dataHex) || dataHex.length % 2 !== 0) {
    return { ok: false, reason: "Contract calldata must be even-length hex." };
  }

  try {
    const raw = await rpc.call("callcontract", [
      contractAddressHex,
      dataHex,
      params.senderAddress,
      normalizeEvmGasLimit(params.gasLimit),
    ]);
    const result = summarizeZhcContractPreflight(raw);
    return params.expectTruthyOutput
      ? requireTruthyContractOutput(result)
      : result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: `Contract dry-run is unavailable: ${message}`,
      raw: message,
    };
  }
}
