/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import {
  abiCallData,
  abiEncodeAddress,
  abiEncodeUint256,
  decodeZrc20TransferData,
  keyPairFromSecret,
  tokenAmountToBaseUnits,
  ZRC20_TRANSFER_SELECTOR,
} from "../src/chains/zhc/tx.js";

const ZHC_ADDRESS = "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi";

describe("ABI and secret-handling security checks", () => {
  it("rejects uint256 overflow and negative values", () => {
    expect(() => abiEncodeUint256(-1n)).toThrow(/negative/);
    expect(() => abiEncodeUint256(1n << 256n)).toThrow(/overflow/);
    expect(abiEncodeUint256((1n << 256n) - 1n)).toHaveLength(64);
  });

  it("rejects malformed ABI argument words", () => {
    expect(() => abiCallData("burn(uint256)", ["01"])).toThrow(/32 bytes/);
    expect(() => abiCallData("burn(uint256)", ["z".repeat(64)])).toThrow(
      /hex/,
    );
  });

  it("does not silently truncate token decimals", () => {
    expect(tokenAmountToBaseUnits("1.00000001", 8)).toBe(100000001n);
    expect(() => tokenAmountToBaseUnits("1.000000001", 8)).toThrow(
      /decimal places/,
    );
  });

  it("decodes and validates ZRC20 transfer calldata", () => {
    const data = abiCallData("transfer(address,uint256)", [
      abiEncodeAddress(ZHC_ADDRESS),
      abiEncodeUint256(123n),
    ]);
    const decoded = decodeZrc20TransferData(data);

    expect(decoded.selector).toBe(ZRC20_TRANSFER_SELECTOR);
    expect(decoded.toAddressHex).toMatch(/^[0-9a-f]{40}$/);
    expect(decoded.amount).toBe(123n);
    expect(() => decodeZrc20TransferData(`${data}00`)).toThrow(/selector.*amount/);
    expect(() => decodeZrc20TransferData(`deadbeef${data.slice(8)}`)).toThrow(
      /selector/,
    );
  });

  it("does not echo private key material in invalid-key errors", () => {
    const secret = "not-a-real-private-key-that-must-not-leak";
    expect(() => keyPairFromSecret(secret)).toThrow(/Invalid WIF/);
    try {
      keyPairFromSecret(secret);
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(secret);
    }
  });
});
