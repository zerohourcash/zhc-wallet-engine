import { describe, expect, it } from "vitest";
import {
  createZhcMessageChallenge,
  signZhcMessage,
  verifyZhcMessageSignature,
} from "../src/chains/zhc/messageSigning.js";
import { calculateSendPreflight } from "../src/chains/zhc/sendPreflight.js";
import { classifyTransactionError } from "../src/chains/zhc/transactionErrors.js";

describe("portable PWA wallet behavior", () => {
  it("signs and verifies ZHC ownership challenges", () => {
    const privateKey = "1".repeat(64);
    const message = createZhcMessageChallenge({
      address: "Zb44zmmS4fJTG6mRNvFNyLtzNthrqwHogf",
      origin: "https://wallet.zeroscan.st",
      nonce: "test-nonce",
    });
    const signed = signZhcMessage(privateKey, message);

    expect(signed.address).toBe("Zb44zmmS4fJTG6mRNvFNyLtzNthrqwHogf");
    expect(verifyZhcMessageSignature(signed, message)).toBe(true);
    expect(verifyZhcMessageSignature(signed, `${message}!`)).toBe(false);
  });

  it("calculates MAX while reserving ZHC network and service fees", () => {
    const result = calculateSendPreflight({
      kind: "zhc",
      chainId: "zhc",
      symbol: "ZHC",
      amountText: "54.5",
      activeBalance: 55,
      visibleBalance: 55,
      zhcFeeReserve: 0.1,
      zhcServiceFeeReserve: 0.5,
    });

    expect(result.feeReserve).toBeCloseTo(0.6);
    expect(result.maxSendable).toBeCloseTo(54.4);
    expect(result.amountExceedsMax).toBe(true);
  });

  it("requires a native gas balance for external token sends", () => {
    const result = calculateSendPreflight({
      kind: "external-token",
      chainId: "bsc-mainnet",
      symbol: "USDT",
      amountText: "100",
      activeBalance: 100,
      visibleBalance: 100,
      nativeFeeBalance: 0.00032377,
    });

    expect(result.feeReserve).toBe(0.0005);
    expect(result.nativeFeeInsufficient).toBe(true);
  });

  it("separates temporary network errors from user and internal errors", () => {
    expect(classifyTransactionError(new Error("RPC timeout")).category).toBe(
      "network",
    );
    expect(
      classifyTransactionError(new Error("Insufficient funds")).category,
    ).toBe("user");
    expect(classifyTransactionError(new Error("unexpected state"))).toMatchObject(
      { category: "bug", reason: "internal_error" },
    );
  });
});
