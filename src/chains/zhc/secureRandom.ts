import { secp256k1 as ecc } from "./ecc.js";
import {
  assertManualEntropy,
  manualEntropyToBytes,
} from "./manualEntropy.js";
import { secureRandomBytes } from "./secureEntropy.js";

export {
  assertManualEntropy,
  manualEntropyToBytes,
} from "./manualEntropy.js";
export {
  isSecureRandomUnavailableError,
  secureRandomBytes,
} from "./secureEntropy.js";

export function secureSecp256k1PrivateKey(manualEntropy?: string): Uint8Array {
  const normalizedManualEntropy = manualEntropy
    ? assertManualEntropy(manualEntropy)
    : undefined;
  for (let attempt = 0; attempt < 128; attempt += 1) {
    const bytes = normalizedManualEntropy
      ? manualEntropyToBytes(
          `${normalizedManualEntropy}:secp256k1:${attempt}`,
          32,
        )
      : secureRandomBytes(32);
    if (ecc.isPrivate(bytes)) return bytes;
  }

  throw new Error("Could not generate a valid secp256k1 private key.");
}
