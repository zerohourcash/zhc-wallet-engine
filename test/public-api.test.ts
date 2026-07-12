import { describe, expect, it } from "vitest";
import {
  ChainAdapterNotImplementedError,
  bitcoin,
  buildRawZhcTxWithMeta,
  deriveBip39ZhcWallet,
  evm,
  qtum,
  ton,
  tron,
  zhc,
} from "../src/index.js";

describe("public API", () => {
  it("keeps top-level ZHC exports stable", () => {
    expect(typeof deriveBip39ZhcWallet).toBe("function");
    expect(typeof buildRawZhcTxWithMeta).toBe("function");
    expect(typeof zhc.buildRawZhcTxWithMeta).toBe("function");
  });

  it("exports chain adapters for future networks without pretending they are live", () => {
    expect(bitcoin.bitcoinAdapter.kind).toBe("utxo");
    expect(qtum.qtumAdapter.kind).toBe("utxo");
    expect(evm.evmAdapter.kind).toBe("account");
    expect(tron.tronAdapter.kind).toBe("account");
    expect(ton.tonAdapter.kind).toBe("ton");
    expect(() => bitcoin.bitcoinAdapter.createWalletFromSeed("")).toThrow(
      ChainAdapterNotImplementedError,
    );
  });
});
