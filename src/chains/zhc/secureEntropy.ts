const SECURE_RANDOM_ERROR_MARKER = "WALLET_SECURE_RANDOM_UNAVAILABLE";

function isAllZero(bytes: Uint8Array): boolean {
  return bytes.every((byte) => byte === 0);
}

function secureRandomError(message: string): Error {
  return new Error(`${SECURE_RANDOM_ERROR_MARKER}: ${message}`);
}

export function isSecureRandomUnavailableError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.includes(SECURE_RANDOM_ERROR_MARKER)
  );
}

export function secureRandomBytes(length: number): Uint8Array {
  if (!Number.isSafeInteger(length) || length <= 0) {
    throw new Error("Invalid random byte length.");
  }

  const getRandomValues = globalThis.crypto?.getRandomValues?.bind(
    globalThis.crypto,
  );
  if (!getRandomValues) {
    throw secureRandomError("Secure random generator is not available.");
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const bytes = new Uint8Array(length);
    getRandomValues(bytes);
    if (!isAllZero(bytes)) return bytes;
  }

  throw secureRandomError("Secure random generator returned invalid entropy.");
}
