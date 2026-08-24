import { Buffer } from "buffer";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { describe, expect, it } from "vitest";
import {
  addressFromKeyPair,
  keyPairFromSecret,
} from "../src/chains/zhc/tx.js";
import { recoverIssuedZhcWalletDat } from "../src/chains/zhc/walletDat.js";

function concat(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function compactBytes(bytes: Uint8Array): Uint8Array {
  if (bytes.length >= 253) throw new Error("Test value is too large.");
  return concat(Uint8Array.of(bytes.length), bytes);
}

function compactString(value: string): Uint8Array {
  return compactBytes(new TextEncoder().encode(value));
}

function int32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setInt32(0, value, true);
  return bytes;
}

function record(data: Uint8Array): Uint8Array {
  if (data.length > 512) throw new Error("Test record is too large.");
  return concat(
    Uint8Array.of(data.length & 0xff, (data.length >>> 8) & 0xff, 1),
    data,
  );
}

function doubleSha256(value: Uint8Array): Uint8Array {
  return sha256(sha256(value));
}

function deriveMasterEncryption(
  password: string,
  salt: Uint8Array,
  iterations: number,
): { key: Uint8Array; iv: Uint8Array } {
  const passwordBytes = new TextEncoder().encode(password);
  let material: Uint8Array = new Uint8Array();
  let digest: Uint8Array = new Uint8Array();
  while (material.length < 48) {
    digest = sha512(concat(digest, passwordBytes, salt));
    for (let index = 1; index < iterations; index += 1) {
      digest = sha512(digest);
    }
    material = concat(material, digest);
  }
  return { key: material.slice(0, 32), iv: material.slice(32, 48) };
}

async function aesCbcEncrypt(
  key: Uint8Array,
  iv: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(key),
    "AES-CBC",
    false,
    ["encrypt"],
  );
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv: Uint8Array.from(iv) },
    cryptoKey,
    Uint8Array.from(data),
  );
  return new Uint8Array(encrypted);
}

async function buildEncryptedWalletDatFixture(): Promise<{
  address: string;
  bytes: Uint8Array;
  password: string;
  privateKeyWif: string;
}> {
  const password = "test-only-password";
  const privateKey = Uint8Array.from(Buffer.from("1".repeat(64), "hex"));
  const keyPair = keyPairFromSecret(Buffer.from(privateKey).toString("hex"));
  const publicKey = Uint8Array.from(keyPair.publicKey);
  const address = addressFromKeyPair(keyPair);
  const masterKey = Uint8Array.from(Buffer.from("2".repeat(64), "hex"));
  const salt = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const iterations = 4;
  const derived = deriveMasterEncryption(password, salt, iterations);
  const encryptedMaster = await aesCbcEncrypt(
    derived.key,
    derived.iv,
    masterKey,
  );
  const encryptedPrivateKey = await aesCbcEncrypt(
    masterKey,
    doubleSha256(publicKey).slice(0, 16),
    privateKey,
  );

  const mkeyValue = concat(
    compactBytes(encryptedMaster),
    compactBytes(salt),
    int32(0),
    int32(iterations),
  );
  const keyMetaValue = concat(
    int32(10),
    new Uint8Array(8),
    compactString("m/88'/0'/7'"),
  );
  const bytes = concat(
    record(compactString("mkey")),
    record(mkeyValue),
    record(concat(compactString("purpose"), compactString(address))),
    record(compactString("receive")),
    record(concat(compactString("name"), compactString(address))),
    record(compactString("Test account")),
    record(concat(compactString("keymeta"), compactBytes(publicKey))),
    record(keyMetaValue),
    record(concat(compactString("ckey"), compactBytes(publicKey))),
    record(compactBytes(encryptedPrivateKey)),
  );
  privateKey.fill(0);
  masterKey.fill(0);
  return { address, bytes, password, privateKeyWif: keyPair.toWIF() };
}

describe("encrypted ZHC wallet.dat recovery", () => {
  it("recovers issued receive keys locally", async () => {
    const fixture = await buildEncryptedWalletDatFixture();
    const result = await recoverIssuedZhcWalletDat(
      fixture.bytes,
      fixture.password,
    );

    expect(result.keyCount).toBe(1);
    expect(result.issuedCount).toBe(1);
    expect(result.issued[0]).toMatchObject({
      address: fixture.address,
      purpose: "receive",
      label: "Test account",
      hdPath: "m/88'/0'/7'",
      selected: true,
    });
    expect(result.issued[0].privateKeyWif).toBe(fixture.privateKeyWif);
  });

  it("rejects the wrong password and malformed input", async () => {
    const fixture = await buildEncryptedWalletDatFixture();
    await expect(
      recoverIssuedZhcWalletDat(fixture.bytes, "wrong-password"),
    ).rejects.toThrow(/Invalid wallet\.dat password/u);
    await expect(recoverIssuedZhcWalletDat(new Uint8Array(), "x")).rejects.toThrow(
      /empty/u,
    );
  });
});
