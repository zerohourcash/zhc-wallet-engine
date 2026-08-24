import { type ZhcRpcCaller, ZhcRpcClient } from "./rpc.js";
import { abiCallData, abiEncodeAddress } from "./tx.js";

function readRpcContractOutput(result: unknown): string {
  if (typeof result === "string") return result.replace(/^0x/iu, "");
  if (!result || typeof result !== "object") return "";
  const row = result as {
    output?: unknown;
    executionResult?: { output?: unknown };
  };
  const output = row.executionResult?.output ?? row.output;
  return typeof output === "string" ? output.replace(/^0x/iu, "") : "";
}

export function parseRpcUint256Output(result: unknown): bigint | null {
  const output = readRpcContractOutput(result);
  if (!/^[0-9a-f]{64,}$/iu.test(output)) return null;
  try {
    return BigInt(`0x${output.slice(-64)}`);
  } catch {
    return null;
  }
}

export function formatTokenUnits(
  raw: bigint,
  decimals: number,
  symbol: string,
): string {
  const safeDecimals = Math.max(0, Math.min(77, Math.trunc(decimals)));
  const scale = 10n ** BigInt(safeDecimals);
  const whole = raw / scale;
  const fraction = raw % scale;
  if (safeDecimals === 0 || fraction === 0n) {
    return `${whole.toString()} ${symbol}`;
  }
  const fractionText = fraction
    .toString()
    .padStart(safeDecimals, "0")
    .replace(/0+$/u, "");
  return `${whole.toString()}.${fractionText} ${symbol}`;
}

export async function fetchZrc20BalanceRaw(
  params: { contractAddressHex: string; ownerAddress: string },
  rpc: ZhcRpcCaller = new ZhcRpcClient(),
): Promise<bigint | null> {
  const dataHex = abiCallData("balanceOf(address)", [
    abiEncodeAddress(params.ownerAddress),
  ]);
  const result = await rpc.call("callcontract", [
    params.contractAddressHex,
    dataHex,
    params.ownerAddress,
  ]);
  return parseRpcUint256Output(result);
}

export async function getZrc20InsufficientBalanceMessage(
  params: {
    contractAddressHex: string;
    ownerAddress: string;
    amountRaw: bigint;
    decimals: number;
    symbol: string;
  },
  rpc: ZhcRpcCaller = new ZhcRpcClient(),
): Promise<string | null> {
  try {
    const balanceRaw = await fetchZrc20BalanceRaw(params, rpc);
    if (balanceRaw === null || balanceRaw >= params.amountRaw) return null;
    return `Insufficient ${params.symbol} balance: ${formatTokenUnits(
      balanceRaw,
      params.decimals,
      params.symbol,
    )} available, ${formatTokenUnits(
      params.amountRaw,
      params.decimals,
      params.symbol,
    )} required.`;
  } catch {
    return null;
  }
}
