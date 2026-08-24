import { describe, expect, it, vi } from "vitest";
import {
  requireTruthyContractOutput,
  runZhcContractCallPreflight,
  summarizeZhcContractPreflight,
} from "../src/chains/zhc/contractPreflight.js";
import {
  fetchZrc20BalanceRaw,
  formatTokenUnits,
  getZrc20InsufficientBalanceMessage,
  parseRpcUint256Output,
} from "../src/chains/zhc/zrc20BalancePreflight.js";

describe("contract dry-run and ZRC20 balance preflight", () => {
  it("summarizes successful, false and panic results", () => {
    const successful = summarizeZhcContractPreflight({
      executionResult: { excepted: "None", output: "0".repeat(63) + "1" },
    });
    expect(successful.ok).toBe(true);
    expect(
      requireTruthyContractOutput({ ...successful, output: "0".repeat(64) }),
    ).toMatchObject({ ok: false, reason: "Contract dry-run returned false." });

    const panic = summarizeZhcContractPreflight({
      executionResult: {
        excepted: "Revert",
        output: `4e487b71${"0".repeat(62)}11`,
      },
    });
    expect(panic).toMatchObject({
      ok: false,
      panicCode: "0x11",
      reason: "Contract arithmetic overflow or underflow.",
    });
  });

  it("runs callcontract through a caller-supplied fallback RPC", async () => {
    const call = vi.fn().mockResolvedValue({
      executionResult: {
        excepted: "None",
        output: "0".repeat(63) + "1",
        gasUsed: 21_000,
      },
    });
    const result = await runZhcContractCallPreflight(
      {
        contractAddressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
        dataHex: "00",
        senderAddress: "Zb44zmmS4fJTG6mRNvFNyLtzNthrqwHogf",
        gasLimit: 2_500_000,
        expectTruthyOutput: true,
      },
      { call },
    );

    expect(result.ok).toBe(true);
    expect(call).toHaveBeenCalledWith("callcontract", [
      "a48d0ee7365ce1add8e595de4d54344239f8ca28",
      "00",
      "Zb44zmmS4fJTG6mRNvFNyLtzNthrqwHogf",
      2_500_000,
    ]);
  });

  it("parses and checks ZRC20 uint256 balances", async () => {
    expect(parseRpcUint256Output({ output: "0".repeat(62) + "7b" })).toBe(
      123n,
    );
    expect(formatTokenUnits(123_450_000n, 8, "USDZ")).toBe("1.2345 USDZ");
    const call = vi.fn().mockResolvedValue({ output: "0".repeat(62) + "7b" });
    const rpc = { call };
    await expect(
      fetchZrc20BalanceRaw(
        {
          contractAddressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
          ownerAddress: "Zb44zmmS4fJTG6mRNvFNyLtzNthrqwHogf",
        },
        rpc,
      ),
    ).resolves.toBe(123n);
    await expect(
      getZrc20InsufficientBalanceMessage(
        {
          contractAddressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
          ownerAddress: "Zb44zmmS4fJTG6mRNvFNyLtzNthrqwHogf",
          amountRaw: 200n,
          decimals: 2,
          symbol: "USDZ",
        },
        rpc,
      ),
    ).resolves.toContain("1.23 USDZ available");
  });
});
