import * as bitcoin from "bitcoinjs-lib";
import { Buffer } from "buffer";
import { ECPairFactory } from "ecpair";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { secp256k1 as ecc } from "./ecc.js";
import { ZHC_NETWORK } from "./network.js";

bitcoin.initEccLib(ecc);

const MAX_WALLET_DAT_BYTES = 512 * 1024 * 1024;
const MAX_RECORD_BYTES = 512;
const MAX_KDF_ITERATIONS = 10_000_000;

let lazyECPair: ReturnType<typeof ECPairFactory> | null = null;

function getECPair() {
  lazyECPair ??= ECPairFactory(ecc);
  return lazyECPair;
}

interface WalletDatItem {
  offset: number;
  data: Uint8Array;
  type?: string;
}

export interface WalletDatIssuedAddress {
  address: string;
  privateKeyWif: string;
  publicKeyHex: string;
  hdPath?: string;
  purpose?: string;
  label?: string;
  issuedOrder?: number;
  selected: boolean;
}

export interface WalletDatRecoveryResult {
  keyCount: number;
  issuedCount: number;
  issued: WalletDatIssuedAddress[];
}

interface MasterKey {
  encrypted: Uint8Array;
  salt: Uint8Array;
  method: number;
  iterations: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function requireBytes(data: Uint8Array, offset: number, length: number): void {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset + length > data.length) {
    throw new Error("Unexpected end of wallet.dat record.");
  }
}

function readCompactSize(data: Uint8Array, offset = 0): [number, number] {
  requireBytes(data, offset, 1);
  const first = data[offset];
  if (first < 253) return [first, offset + 1];
  if (first === 253) {
    requireBytes(data, offset + 1, 2);
    const value = new DataView(
      data.buffer,
      data.byteOffset + offset + 1,
      2,
    ).getUint16(0, true);
    return [value, offset + 3];
  }
  if (first === 254) {
    requireBytes(data, offset + 1, 4);
    const value = new DataView(
      data.buffer,
      data.byteOffset + offset + 1,
      4,
    ).getUint32(0, true);
    return [value, offset + 5];
  }
  requireBytes(data, offset + 1, 8);
  const value = new DataView(
    data.buffer,
    data.byteOffset + offset + 1,
    8,
  ).getBigUint64(0, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("wallet.dat record is too large.");
  }
  return [Number(value), offset + 9];
}

function readBytes(data: Uint8Array, offset = 0): [Uint8Array, number] {
  const [length, afterLength] = readCompactSize(data, offset);
  const end = afterLength + length;
  requireBytes(data, afterLength, length);
  return [data.slice(afterLength, end), end];
}

function readString(data: Uint8Array, offset = 0): [string, number] {
  const [bytes, after] = readBytes(data, offset);
  return [new TextDecoder().decode(bytes), after];
}

function readInt32LE(data: Uint8Array, offset: number): number {
  requireBytes(data, offset, 4);
  return new DataView(data.buffer, data.byteOffset + offset, 4).getInt32(
    0,
    true,
  );
}

function itemType(data: Uint8Array): string | undefined {
  try {
    const [type] = readString(data, 0);
    return [
      "ckey",
      "mkey",
      "keymeta",
      "name",
      "purpose",
      "destdata",
      "pool",
    ].includes(type)
      ? type
      : undefined;
  } catch {
    return undefined;
  }
}

function parseMkeyValue(data: Uint8Array): MasterKey | null {
  try {
    let offset = 0;
    const [encrypted, afterEncrypted] = readBytes(data, offset);
    offset = afterEncrypted;
    const [salt, afterSalt] = readBytes(data, offset);
    offset = afterSalt;
    const method = readInt32LE(data, offset);
    offset += 4;
    const iterations = readInt32LE(data, offset);
    if (
      encrypted.length !== 48 ||
      salt.length !== 8 ||
      iterations <= 0 ||
      iterations > MAX_KDF_ITERATIONS
    ) {
      return null;
    }
    return { encrypted, salt, method, iterations };
  } catch {
    return null;
  }
}

function parseCkeyKey(data: Uint8Array): Uint8Array | null {
  try {
    const [type, offset] = readString(data, 0);
    if (type !== "ckey") return null;
    const [publicKey, end] = readBytes(data, offset);
    if (end !== data.length) return null;
    return publicKey.length === 33 || publicKey.length === 65 ? publicKey : null;
  } catch {
    return null;
  }
}

function parseEncryptedKeyValue(data: Uint8Array): Uint8Array | null {
  try {
    const [encrypted, end] = readBytes(data, 0);
    return end === data.length && encrypted.length === 48 ? encrypted : null;
  } catch {
    return null;
  }
}

function parseAddressKey(data: Uint8Array, expectedType: string): string | null {
  try {
    const [type, offset] = readString(data, 0);
    if (type !== expectedType) return null;
    const [address, end] = readString(data, offset);
    return end === data.length && address.startsWith("Z") ? address : null;
  } catch {
    return null;
  }
}

function parseStringValue(data: Uint8Array): string | null {
  try {
    const [value, end] = readString(data, 0);
    return end === data.length ? value : null;
  } catch {
    return null;
  }
}

function parseKeyMeta(data: Uint8Array): Uint8Array | null {
  try {
    const [type, offset] = readString(data, 0);
    if (type !== "keymeta") return null;
    const [publicKey, end] = readBytes(data, offset);
    return end === data.length ? publicKey : null;
  } catch {
    return null;
  }
}

function parseKeyMetaValue(data: Uint8Array): { hdPath?: string } | null {
  try {
    const version = readInt32LE(data, 0);
    if (version < 10) return {};
    const [hdPath] = readString(data, 12);
    return { hdPath };
  } catch {
    return null;
  }
}

function isLikelyWalletDatValue(data: Uint8Array): boolean {
  return (
    parseMkeyValue(data) !== null ||
    parseEncryptedKeyValue(data) !== null ||
    parseStringValue(data) !== null ||
    parseKeyMetaValue(data) !== null
  );
}

function scanBerkeleyItems(file: Uint8Array): WalletDatItem[] {
  const items: WalletDatItem[] = [];
  const seen = new Set<number>();
  for (let offset = 0; offset + 3 < file.length; offset += 1) {
    const length = file[offset] | (file[offset + 1] << 8);
    if (length <= 0 || length > MAX_RECORD_BYTES || file[offset + 2] !== 1) {
      continue;
    }
    const dataStart = offset + 3;
    const dataEnd = dataStart + length;
    if (dataEnd > file.length || seen.has(dataStart)) continue;
    const data = file.slice(dataStart, dataEnd);
    const type = itemType(data);
    if (!type && !isLikelyWalletDatValue(data)) continue;
    seen.add(dataStart);
    items.push({ offset: dataStart, data, type });
    offset = dataEnd - 1;
  }
  return items.sort((a, b) => a.offset - b.offset);
}

async function aesCbcDecryptPkcs7(
  key: Uint8Array,
  iv: Uint8Array,
  encrypted: Uint8Array,
): Promise<Uint8Array> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("WebCrypto AES is unavailable.");
  }
  const keyBytes = Uint8Array.from(key);
  const ivBytes = Uint8Array.from(iv);
  const encryptedBytes = Uint8Array.from(encrypted);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-CBC" },
    false,
    ["decrypt"],
  );
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: "AES-CBC", iv: ivBytes },
    cryptoKey,
    encryptedBytes,
  );
  return new Uint8Array(decrypted);
}

function evpBytesToKeySha512(
  password: string,
  salt: Uint8Array,
  iterations: number,
): { key: Uint8Array; iv: Uint8Array } {
  const pass = new TextEncoder().encode(password);
  let data: Uint8Array = new Uint8Array();
  let digest: Uint8Array = new Uint8Array();
  while (data.length < 48) {
    digest = sha512(concatBytes(digest, pass, salt));
    for (let index = 1; index < iterations; index += 1) {
      digest = sha512(digest);
    }
    data = concatBytes(data, digest);
  }
  return { key: data.slice(0, 32), iv: data.slice(32, 48) };
}

function doubleSha256(bytes: Uint8Array): Uint8Array {
  return sha256(sha256(bytes));
}

function zhcAddressFromPublicKey(publicKey: Uint8Array): string {
  const { address } = bitcoin.payments.p2pkh({
    pubkey: Buffer.from(publicKey),
    network: ZHC_NETWORK,
  });
  if (!address) throw new Error("Could not derive ZHC address.");
  return address;
}

function privateKeyToWif(
  privateKey: Uint8Array,
  compressed: boolean,
): string {
  return getECPair()
    .fromPrivateKey(Buffer.from(privateKey), {
      compressed,
      network: ZHC_NETWORK,
    })
    .toWIF();
}

function publicKeyFromPrivateKey(
  privateKey: Uint8Array,
  compressed: boolean,
): Uint8Array {
  const publicKey = ecc.pointFromScalar(privateKey, compressed);
  if (!publicKey) throw new Error("Could not derive public key.");
  return new Uint8Array(publicKey);
}

function findAdjacentValue(
  items: WalletDatItem[],
  index: number,
  parser: (data: Uint8Array) => unknown,
  claimedOffsets?: Set<number>,
): Uint8Array | null {
  for (const adjacentIndex of [index - 1, index + 1]) {
    const item = items[adjacentIndex];
    if (
      !item ||
      item.type ||
      claimedOffsets?.has(item.offset) ||
      !parser(item.data)
    ) {
      continue;
    }
    claimedOffsets?.add(item.offset);
    return item.data;
  }
  return null;
}

function issuedOrderFromDestdata(value: string): number | undefined {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length < 8) return undefined;
  const order = new DataView(
    bytes.buffer,
    bytes.byteOffset + 4,
    4,
  ).getUint32(0, true);
  return Number.isFinite(order) && order > 0 ? order : undefined;
}

function inputBytes(file: ArrayBuffer | Uint8Array): Uint8Array {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  if (bytes.length === 0) throw new Error("wallet.dat is empty.");
  if (bytes.length > MAX_WALLET_DAT_BYTES) {
    throw new Error("wallet.dat is too large.");
  }
  return bytes;
}

export async function recoverIssuedZhcWalletDat(
  file: ArrayBuffer | Uint8Array,
  password: string,
): Promise<WalletDatRecoveryResult> {
  if (typeof password !== "string" || password.length > 4096) {
    throw new Error("Invalid wallet.dat password.");
  }
  const items = scanBerkeleyItems(inputBytes(file));
  const masterKeys: MasterKey[] = [];
  const encryptedKeys = new Map<
    string,
    { publicKey: Uint8Array; encrypted: Uint8Array }
  >();
  const purposes = new Map<string, string>();
  const labels = new Map<string, string>();
  const issuedOrders = new Map<string, number>();
  const hdPaths = new Map<string, string>();
  const claimedStringOffsets = new Set<number>();

  items.forEach((item, index) => {
    if (!item.type) return;
    if (item.type === "mkey") {
      const value = findAdjacentValue(
        items,
        index,
        parseMkeyValue,
      );
      const parsed = value ? parseMkeyValue(value) : null;
      if (parsed) masterKeys.push(parsed);
      return;
    }
    if (item.type === "purpose") {
      const address = parseAddressKey(item.data, "purpose");
      const value = findAdjacentValue(
        items,
        index,
        parseStringValue,
        claimedStringOffsets,
      );
      const purpose = value ? parseStringValue(value) : null;
      if (address && purpose) purposes.set(address, purpose);
      return;
    }
    if (item.type === "name") {
      const address = parseAddressKey(item.data, "name");
      const value = findAdjacentValue(
        items,
        index,
        parseStringValue,
        claimedStringOffsets,
      );
      const label = value ? parseStringValue(value) : null;
      if (address && label !== null) labels.set(address, label);
      return;
    }
    if (item.type === "destdata") {
      const address = parseAddressKey(item.data, "destdata");
      const value = findAdjacentValue(
        items,
        index,
        parseStringValue,
        claimedStringOffsets,
      );
      const rawValue = value ? parseStringValue(value) : null;
      const order = rawValue ? issuedOrderFromDestdata(rawValue) : undefined;
      if (address && order) issuedOrders.set(address, order);
      return;
    }
    if (item.type === "keymeta") {
      const publicKey = parseKeyMeta(item.data);
      const value = findAdjacentValue(
        items,
        index,
        parseKeyMetaValue,
      );
      const metadata = value ? parseKeyMetaValue(value) : null;
      if (publicKey && metadata?.hdPath) {
        hdPaths.set(bytesToHex(publicKey), metadata.hdPath);
      }
    }
  });

  if (masterKeys.length === 0) {
    throw new Error("Encrypted master key was not found in wallet.dat.");
  }

  const issuedAddresses = new Set(
    [...purposes.entries()]
      .filter(([, purpose]) => purpose === "receive")
      .map(([address]) => address),
  );
  if (issuedAddresses.size === 0) {
    throw new Error("No issued receive addresses were found in wallet.dat.");
  }

  for (const [index, item] of items.entries()) {
    if (item.type !== "ckey") continue;
    const publicKey = parseCkeyKey(item.data);
    const value = findAdjacentValue(
      items,
      index,
      parseEncryptedKeyValue,
    );
    const encrypted = value ? parseEncryptedKeyValue(value) : null;
    if (!publicKey || !encrypted) continue;
    const address = zhcAddressFromPublicKey(publicKey);
    if (issuedAddresses.has(address)) {
      encryptedKeys.set(bytesToHex(publicKey), { publicKey, encrypted });
      if (encryptedKeys.size >= issuedAddresses.size) break;
    }
  }

  if (encryptedKeys.size === 0) {
    throw new Error(
      "Encrypted private keys for issued addresses were not found in wallet.dat.",
    );
  }

  for (const master of masterKeys) {
    if (master.method !== 0) continue;
    let masterKey: Uint8Array | undefined;
    let derivedKey: Uint8Array | undefined;
    let derivedIv: Uint8Array | undefined;
    try {
      const derived = evpBytesToKeySha512(
        password,
        master.salt,
        master.iterations,
      );
      derivedKey = derived.key;
      derivedIv = derived.iv;
      masterKey = await aesCbcDecryptPkcs7(
        derivedKey,
        derivedIv,
        master.encrypted,
      );
      if (masterKey.length !== 32) continue;

      const issued: WalletDatIssuedAddress[] = [];
      for (const { publicKey, encrypted } of encryptedKeys.values()) {
        let decrypted: Uint8Array | undefined;
        let privateKey: Uint8Array | undefined;
        try {
          const ivForKey = doubleSha256(publicKey).slice(0, 16);
          decrypted = await aesCbcDecryptPkcs7(
            masterKey,
            ivForKey,
            encrypted,
          );
          privateKey = decrypted.slice(0, 32);
          if (!ecc.isPrivate(privateKey)) continue;
          const compressed = publicKey.length === 33;
          const derivedPublicKey = publicKeyFromPrivateKey(
            privateKey,
            compressed,
          );
          if (bytesToHex(derivedPublicKey) !== bytesToHex(publicKey)) continue;
          const address = zhcAddressFromPublicKey(publicKey);
          issued.push({
            address,
            privateKeyWif: privateKeyToWif(privateKey, compressed),
            publicKeyHex: bytesToHex(publicKey),
            hdPath: hdPaths.get(bytesToHex(publicKey)),
            purpose: purposes.get(address),
            label: labels.get(address),
            issuedOrder: issuedOrders.get(address),
            selected: true,
          });
        } catch {
          // A wrong master key or damaged ckey must not prevent checking the
          // remaining master/key records.
        } finally {
          privateKey?.fill(0);
          decrypted?.fill(0);
        }
      }

      if (issued.length > 0) {
        issued.sort((left, right) => {
          const leftOrder = left.issuedOrder ?? Number.MAX_SAFE_INTEGER;
          const rightOrder = right.issuedOrder ?? Number.MAX_SAFE_INTEGER;
          return leftOrder !== rightOrder
            ? leftOrder - rightOrder
            : left.address.localeCompare(right.address);
        });
        return {
          keyCount: encryptedKeys.size,
          issuedCount: issued.length,
          issued,
        };
      }
    } catch {
      // Try the next master-key record.
    } finally {
      derivedKey?.fill(0);
      derivedIv?.fill(0);
      masterKey?.fill(0);
    }
  }

  throw new Error("Invalid wallet.dat password or unsupported encryption.");
}
