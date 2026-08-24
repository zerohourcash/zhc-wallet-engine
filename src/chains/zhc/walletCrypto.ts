import { Buffer } from "buffer";
import {
  assertManualEntropy,
  manualEntropyToBytes,
} from "./manualEntropy.js";
import { secureRandomBytes } from "./secureEntropy.js";

export const ZHC_WALLET_CIPHER_VERSION = "v4";
export const ZHC_WALLET_KDF_ITERATIONS = 10_000;

export interface ZhcEncryptedSecret {
  iv: string;
  salt: string;
  encryptedData: string;
}

function subtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error("WebCrypto is unavailable.");
  }
  return globalThis.crypto.subtle;
}

function randomBytes(
  length: number,
  options?: { manualEntropy?: string; label?: string },
): Uint8Array {
  if (!options?.manualEntropy) return secureRandomBytes(length);
  const entropy = assertManualEntropy(options.manualEntropy);
  return manualEntropyToBytes(
    `${entropy}:encryption:${options.label || "bytes"}`,
    length,
  );
}

function fromBase64(value: string, label: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(value) || value.length % 4 !== 0) {
    throw new Error(`Invalid ${label} base64.`);
  }
  return Uint8Array.from(Buffer.from(value, "base64"));
}

async function deriveKeys(
  password: string,
  salt: Uint8Array,
): Promise<{ encryptionKey: Uint8Array; macKey: Uint8Array }> {
  const crypto = subtle();
  const passwordKey = await crypto.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: Uint8Array.from(salt),
      iterations: ZHC_WALLET_KDF_ITERATIONS,
    },
    passwordKey,
    512,
  );
  const material = new Uint8Array(bits);
  const keys = {
    encryptionKey: material.slice(0, 32),
    macKey: material.slice(32, 64),
  };
  material.fill(0);
  return keys;
}

async function hmacHex(key: Uint8Array, message: string): Promise<string> {
  const crypto = subtle();
  const cryptoKey = await crypto.importKey(
    "raw",
    Uint8Array.from(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(message),
  );
  return Buffer.from(signature).toString("hex");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function encryptZhcWalletSecret(
  secret: string,
  password: string,
  options?: { manualEntropy?: string },
): Promise<ZhcEncryptedSecret> {
  if (!password) throw new Error("Wallet password is required.");
  const iv = randomBytes(16, {
    manualEntropy: options?.manualEntropy,
    label: "wallet-iv",
  });
  const salt = randomBytes(16, {
    manualEntropy: options?.manualEntropy,
    label: "wallet-salt",
  });
  const ivBase64 = Buffer.from(iv).toString("base64");
  const saltBase64 = Buffer.from(salt).toString("base64");
  const keys = await deriveKeys(password, salt);
  try {
    const encryptionKey = await subtle().importKey(
      "raw",
      Uint8Array.from(keys.encryptionKey),
      "AES-CBC",
      false,
      ["encrypt"],
    );
    const ciphertext = await subtle().encrypt(
      { name: "AES-CBC", iv: Uint8Array.from(iv) },
      encryptionKey,
      new TextEncoder().encode(secret),
    );
    const encryptedBase64 = Buffer.from(ciphertext).toString("base64");
    const authenticated = `${ZHC_WALLET_CIPHER_VERSION}:${ivBase64}:${saltBase64}:${encryptedBase64}`;
    const mac = await hmacHex(keys.macKey, authenticated);
    return {
      iv: ivBase64,
      salt: saltBase64,
      encryptedData: `${ZHC_WALLET_CIPHER_VERSION}:${encryptedBase64}:${mac}`,
    };
  } finally {
    keys.encryptionKey.fill(0);
    keys.macKey.fill(0);
  }
}

export async function decryptZhcWalletSecret(
  encryptedData: string,
  iv: string,
  salt: string,
  password: string,
): Promise<string> {
  if (!password) throw new Error("Wallet password is required.");
  const [version, encryptedBase64, mac, extra] = encryptedData.split(":");
  if (
    version !== ZHC_WALLET_CIPHER_VERSION ||
    !encryptedBase64 ||
    !/^[0-9a-f]{64}$/iu.test(mac || "") ||
    extra !== undefined
  ) {
    throw new Error("Unsupported or invalid wallet encryption payload.");
  }
  const ivBytes = fromBase64(iv, "wallet IV");
  const saltBytes = fromBase64(salt, "wallet salt");
  const encryptedBytes = fromBase64(encryptedBase64, "wallet ciphertext");
  if (ivBytes.length !== 16 || saltBytes.length !== 16) {
    throw new Error("Invalid wallet encryption parameters.");
  }
  const keys = await deriveKeys(password, saltBytes);
  try {
    const authenticated = `${version}:${iv}:${salt}:${encryptedBase64}`;
    const expectedMac = await hmacHex(keys.macKey, authenticated);
    if (!constantTimeEqual(mac.toLowerCase(), expectedMac)) {
      throw new Error("Invalid wallet password or corrupted wallet data.");
    }
    const encryptionKey = await subtle().importKey(
      "raw",
      Uint8Array.from(keys.encryptionKey),
      "AES-CBC",
      false,
      ["decrypt"],
    );
    const plaintext = await subtle().decrypt(
      { name: "AES-CBC", iv: Uint8Array.from(ivBytes) },
      encryptionKey,
      Uint8Array.from(encryptedBytes),
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Invalid wallet password or corrupted wallet data."
    ) {
      throw error;
    }
    throw new Error("Invalid wallet password or corrupted wallet data.");
  } finally {
    keys.encryptionKey.fill(0);
    keys.macKey.fill(0);
  }
}
