import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha2.js";
import { addressFromKeyPair, keyPairFromSecret } from "./tx.js";

const LEGACY_WEB_WALLET_VERSION = "0.1";

export interface LegacyZhcWebWalletRecovery {
  address: string;
  privateKeyWif: string;
  publicKeyHex: string;
}

function parseEnvelope(raw: string): string | null {
  try {
    const envelope = JSON.parse(raw) as { version?: string; content?: string };
    return envelope.version === LEGACY_WEB_WALLET_VERSION &&
      typeof envelope.content === "string" &&
      envelope.content
      ? envelope.content
      : null;
  } catch {
    return null;
  }
}

export function parseLegacyZhcWebWalletEnvelope(raw: string): string | null {
  return parseEnvelope(raw.trim());
}

export async function decryptLegacyZhcWebWalletContent(
  encryptedContent: string,
  password: string,
): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto is unavailable.");
  let encryptedBytes: Uint8Array;
  try {
    encryptedBytes = Uint8Array.from(Buffer.from(encryptedContent, "base64"));
  } catch {
    throw new Error("Invalid legacy keyfile content.");
  }
  if (encryptedBytes.length < 17) {
    throw new Error("Invalid legacy keyfile content.");
  }
  const keyBytes = sha256(
    new TextEncoder().encode(`${password}${LEGACY_WEB_WALLET_VERSION}`),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(keyBytes),
    "AES-CTR",
    false,
    ["decrypt"],
  );
  try {
    const decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-CTR",
        counter: Uint8Array.from(encryptedBytes.slice(0, 16)),
        length: 128,
      },
      key,
      Uint8Array.from(encryptedBytes.slice(16)),
    );
    const secret = new TextDecoder("utf-8", { fatal: true })
      .decode(decrypted)
      .trim();
    if (!secret) throw new Error("Empty keyfile secret.");
    return secret;
  } catch {
    throw new Error("Invalid legacy keyfile password or content.");
  }
}

export async function recoverLegacyZhcWebWallet(
  rawFileText: string,
  password: string,
): Promise<LegacyZhcWebWalletRecovery> {
  const content = parseEnvelope(rawFileText.trim());
  if (!content) throw new Error("Unsupported legacy ZHC Web Wallet keyfile.");
  const privateKeyWif = await decryptLegacyZhcWebWalletContent(
    content,
    password,
  );
  try {
    const keyPair = keyPairFromSecret(privateKeyWif);
    return {
      address: addressFromKeyPair(keyPair),
      privateKeyWif: keyPair.toWIF(),
      publicKeyHex: Buffer.from(keyPair.publicKey).toString("hex"),
    };
  } catch {
    throw new Error("Legacy keyfile did not contain a valid ZHC private key.");
  }
}
