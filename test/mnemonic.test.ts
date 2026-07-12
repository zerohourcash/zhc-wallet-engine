import { describe, expect, it } from "vitest";
import {
  deriveBip39ZhcWallet,
  generateBip39ZhcWallet,
  isValidBip39Mnemonic,
  normalizeMnemonicPhrase,
  ZHC_DEFAULT_DERIVATION_PATH,
} from "../src/chains/zhc/mnemonic.js";
import { addressFromKeyPair, keyPairFromSecret } from "../src/chains/zhc/tx.js";

describe("BIP39 ZHC wallet derivation", () => {
  it("normalizes spaces and case", () => {
    expect(normalizeMnemonicPhrase("  Foo   BAR  ")).toBe("foo bar");
  });

  it("generates valid 12 and 24 word BIP39 wallets", () => {
    const twelve = generateBip39ZhcWallet(12);
    const twentyFour = generateBip39ZhcWallet(24);

    expect(twelve.words).toHaveLength(12);
    expect(twelve.mnemonicFormat).toBe("bip39");
    expect(isValidBip39Mnemonic(twelve.mnemonic)).toBe(true);
    expect(twelve.derivationPath).toBe(ZHC_DEFAULT_DERIVATION_PATH);
    expect(twelve.address).toMatch(/^Z/);

    expect(twentyFour.words).toHaveLength(24);
    expect(twentyFour.mnemonicFormat).toBe("bip39");
    expect(isValidBip39Mnemonic(twentyFour.mnemonic)).toBe(true);
    expect(twentyFour.address).toMatch(/^Z/);
  });

  it("derives deterministic ZHC addresses from a standard BIP39 phrase", () => {
    const mnemonic =
      "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    const first = deriveBip39ZhcWallet(mnemonic);
    const second = deriveBip39ZhcWallet(mnemonic);

    expect(first.address).toBe(second.address);
    expect(first.privateKeyWif).toBe(second.privateKeyWif);
    expect(first.words).toHaveLength(12);
    expect(addressFromKeyPair(keyPairFromSecret(first.privateKeyWif))).toBe(
      first.address,
    );
  });

  it("rejects invalid phrases", () => {
    expect(() => deriveBip39ZhcWallet("word1 word2")).toThrow();
  });
});
