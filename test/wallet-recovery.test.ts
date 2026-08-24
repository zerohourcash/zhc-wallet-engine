import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha2.js";
import { describe, expect, it } from "vitest";
import {
  buildWalletBackup,
  encryptWalletBackup,
  parseWalletBackup,
  walletBackupFileName,
} from "../src/chains/zhc/walletBackup.js";
import { decryptZhcWalletSecret } from "../src/chains/zhc/walletCrypto.js";
import {
  decryptLegacyZhcWebWalletContent,
  parseLegacyZhcWebWalletEnvelope,
  recoverLegacyZhcWebWallet,
} from "../src/chains/zhc/legacyWebWallet.js";
import {
  addressFromKeyPair,
  keyPairFromSecret,
} from "../src/chains/zhc/tx.js";

async function encryptLegacyKeyfile(
  secret: string,
  password: string,
): Promise<string> {
  const version = "0.1";
  const iv = Uint8Array.from({ length: 16 }, (_, index) => index + 1);
  const keyBytes = sha256(new TextEncoder().encode(`${password}${version}`));
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(keyBytes),
    "AES-CTR",
    false,
    ["encrypt"],
  );
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-CTR", counter: iv, length: 128 },
    key,
    new TextEncoder().encode(secret),
  );
  return JSON.stringify({
    version,
    content: Buffer.concat([iv, Buffer.from(encrypted)]).toString("base64"),
  });
}

describe("PWA-compatible wallet recovery formats", () => {
  it("decrypts the existing CryptoJS PWA v4 format", async () => {
    await expect(
      decryptZhcWalletSecret(
        "v4:3xZG0zTNrD5Ylc+N8KryOA==:67aea123397ef2903dde61549c2b2693019482b47238ddca6261072dddefbc78",
        "AQIDBAUGBwgJCgsMDQ4PEA==",
        "ERITFBUWFxgZGhscHR4fIA==",
        "test-password",
      ),
    ).resolves.toBe("test-secret");
  });

  it("round-trips authenticated encrypted wallet backups", async () => {
    const keyPair = keyPairFromSecret("1".repeat(64));
    const address = addressFromKeyPair(keyPair);
    const backup = buildWalletBackup(
      [
        {
          address,
          chain: "zhc",
          chainLabel: "ZHCASH",
          name: "Primary",
          privateKey: keyPair.toWIF(),
          selected: true,
        },
      ],
      "2026-08-24T00:00:00.000Z",
    );
    const encrypted = await encryptWalletBackup(backup, "123456", {
      manualEntropy: "backup-test-entropy".repeat(80),
    });
    const restored = await parseWalletBackup(
      JSON.stringify(encrypted),
      "123456",
    );

    expect(restored).toEqual(backup);
    await expect(
      parseWalletBackup(JSON.stringify(encrypted), "wrong"),
    ).rejects.toThrow(/password|corrupted/u);
    expect(
      walletBackupFileName(
        true,
        "ZHC Wallet",
        new Date("2026-08-24T01:02:03.000Z"),
      ),
    ).toBe("zhc-wallet-backup-20260824T010203Z.encrypted.json");
  });

  it("recovers the legacy ZHC Web Wallet 0.1 keyfile", async () => {
    await expect(
      decryptLegacyZhcWebWalletContent(
        "ZbGVHL2swvbe+3h+KAbneUGY3rHq9vcXcXFVr+r5jt8wP3NX",
        "test-pass-9",
      ),
    ).resolves.toBe("plain-secret-payload");

    const keyPair = keyPairFromSecret("2".repeat(64));
    const raw = await encryptLegacyKeyfile(keyPair.toWIF(), "legacy-password");
    expect(parseLegacyZhcWebWalletEnvelope(raw)).toMatch(/^[A-Za-z0-9+/=]+$/u);
    const recovered = await recoverLegacyZhcWebWallet(raw, "legacy-password");

    expect(recovered).toMatchObject({
      address: addressFromKeyPair(keyPair),
      privateKeyWif: keyPair.toWIF(),
    });
    await expect(
      recoverLegacyZhcWebWallet(raw, "wrong-password"),
    ).rejects.toThrow(/password|private key/u);
  });
});
