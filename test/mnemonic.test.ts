import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deriveBip39ZhcWallet,
  deriveZhcWalletFromLegacyMnemonic,
  generateBip39ZhcWallet,
  generateZhcWallet24,
  isValidBip39Mnemonic,
  isZhlinkMnemonic,
  normalizeMnemonicPhrase,
  privateKeyHexFromZhlinkMnemonic,
  zhlinkMnemonicFromPrivateKeyHex,
  ZHC_DEFAULT_DERIVATION_PATH,
} from "../src/chains/zhc/mnemonic.js";
import { secureRandomBytes } from "../src/chains/zhc/secureRandom.js";
import { addressFromKeyPair, keyPairFromSecret } from "../src/chains/zhc/tx.js";

const originalCrypto = globalThis.crypto;

function setCryptoForTest(value: Crypto | undefined): void {
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value,
  });
}

describe("BIP39 ZHC wallet derivation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setCryptoForTest(originalCrypto);
  });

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

  it("never falls back to Math.random for wallet entropy", () => {
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random must not be used for wallet keys.");
    });
    expect(generateBip39ZhcWallet(12).address).toMatch(/^Z/u);
    expect(generateZhcWallet24().address).toMatch(/^Z/u);
  });

  it("fails closed when WebCrypto is unavailable or returns zero entropy", () => {
    setCryptoForTest(undefined);
    expect(() => secureRandomBytes(32)).toThrow(/Secure random generator/u);
    expect(() => generateBip39ZhcWallet(12)).toThrow(
      /Secure random generator/u,
    );

    setCryptoForTest({
      getRandomValues: <T extends ArrayBufferView | null>(array: T): T => array,
    } as Crypto);
    expect(() => secureRandomBytes(32)).toThrow(/invalid entropy/u);
  });

  it("supports deterministic manual entropy without WebCrypto", () => {
    setCryptoForTest(undefined);
    const manualEntropy = Array.from({ length: 220 }, (_, index) =>
      `sample:${index}:${(index * 7919) % 104729}:${(index * 15485863) % 32452843}`,
    ).join("|");
    const first = generateBip39ZhcWallet(12, { manualEntropy });
    const second = generateBip39ZhcWallet(12, { manualEntropy });
    expect(first.mnemonic).toBe(second.mnemonic);
    expect(first.address).toBe(second.address);
    expect(() =>
      generateBip39ZhcWallet(12, { manualEntropy: "short" }),
    ).toThrow(/too short/u);
    expect(() =>
      generateBip39ZhcWallet(12, { manualEntropy: "x".repeat(1010) }),
    ).toThrow(/too short/u);
    expect(() =>
      generateZhcWallet24({ manualEntropy: "x".repeat(1010) }),
    ).toThrow(/too short/u);
  });

  it("round-trips current wallet legacy ZHLink mnemonics", () => {
    const privateKeyHex = "1".repeat(64);
    const mnemonic = zhlinkMnemonicFromPrivateKeyHex(privateKeyHex);
    expect(mnemonic.split(" ")).toHaveLength(24);
    expect(isZhlinkMnemonic(mnemonic)).toBe(true);
    expect(privateKeyHexFromZhlinkMnemonic(mnemonic)).toBe(privateKeyHex);
    const restored = deriveZhcWalletFromLegacyMnemonic(mnemonic);
    expect(restored.mnemonicFormat).toBe("zhlink");
    expect(restored.address).toMatch(/^Z/u);
  });
});
