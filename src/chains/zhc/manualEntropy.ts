import { sha512 } from "@noble/hashes/sha2.js";

export const MANUAL_ENTROPY_MIN_CHARS = 1024;

export function assertManualEntropy(entropy: string): string {
  const normalized = entropy.trim();
  if (normalized.length < MANUAL_ENTROPY_MIN_CHARS) {
    throw new Error("Manual entropy is too short.");
  }
  return normalized;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function manualEntropyToBytes(
  entropy: string,
  length: number,
): Uint8Array {
  if (!Number.isSafeInteger(length) || length <= 0) {
    throw new Error("Invalid random byte length.");
  }
  const normalized = assertManualEntropy(entropy);

  const encoder = new TextEncoder();
  const seed = sha512(
    encoder.encode(`zhc-wallet-manual-entropy-v1:${normalized}`),
  );
  const blocks: Uint8Array[] = [];
  let currentLength = 0;
  let counter = 0;
  while (currentLength < length) {
    const block = sha512(
      concatBytes([
        seed,
        encoder.encode(`:${counter}:`),
        encoder.encode(bytesToHex(seed.slice(0, 16))),
      ]),
    );
    blocks.push(block);
    currentLength += block.length;
    counter += 1;
  }
  return concatBytes(blocks).slice(0, length);
}
