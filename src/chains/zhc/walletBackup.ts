import {
  decryptZhcWalletSecret,
  encryptZhcWalletSecret,
  ZHC_WALLET_KDF_ITERATIONS,
} from "./walletCrypto.js";
import type { WalletChainId } from "./sendPreflight.js";

export const WALLET_BACKUP_TYPE = "zhcash-wallet-backup";
export const WALLET_BACKUP_VERSION = 1;

export interface WalletBackupRow {
  address: string;
  chain: WalletChainId;
  chainLabel: string;
  name: string;
  privateKey: string;
  selected?: boolean;
}

export interface WalletBackupPlain {
  type: typeof WALLET_BACKUP_TYPE;
  version: typeof WALLET_BACKUP_VERSION;
  encrypted?: false;
  exportedAt: string;
  wallets: WalletBackupRow[];
}

export interface WalletBackupEncrypted {
  type: typeof WALLET_BACKUP_TYPE;
  version: typeof WALLET_BACKUP_VERSION;
  encrypted: true;
  exportedAt: string;
  kdf: { name: "PBKDF2-SHA256"; iterations: number };
  cipher: {
    name: "ZHWalletPrivateKeyCipher-v4";
    iv: string;
    salt: string;
    data: string;
  };
}

export type WalletBackupFile = WalletBackupPlain | WalletBackupEncrypted;

function normalizeRows(rows: WalletBackupRow[]): WalletBackupRow[] {
  if (rows.length > 10_000) throw new Error("Wallet backup contains too many rows.");
  return rows.map((row) => {
    const address = String(row.address || "").trim();
    const privateKey = String(row.privateKey || "").trim();
    if (!address || !privateKey) {
      throw new Error("Wallet backup row is missing an address or private key.");
    }
    return {
      address,
      chain: (row.chain || "zhc") as WalletChainId,
      chainLabel: String(row.chainLabel || row.chain || "ZHCASH"),
      name: String(row.name || ""),
      privateKey,
      selected: Boolean(row.selected),
    };
  });
}

export function buildWalletBackup(
  wallets: WalletBackupRow[],
  exportedAt = new Date().toISOString(),
): WalletBackupPlain {
  return {
    type: WALLET_BACKUP_TYPE,
    version: WALLET_BACKUP_VERSION,
    encrypted: false,
    exportedAt,
    wallets: normalizeRows(wallets),
  };
}

export async function encryptWalletBackup(
  backup: WalletBackupPlain,
  password: string,
  options?: { manualEntropy?: string },
): Promise<WalletBackupEncrypted> {
  const encrypted = await encryptZhcWalletSecret(
    JSON.stringify(parseWalletBackupPlain(JSON.stringify(backup))),
    password,
    options,
  );
  return {
    type: WALLET_BACKUP_TYPE,
    version: WALLET_BACKUP_VERSION,
    encrypted: true,
    exportedAt: new Date().toISOString(),
    kdf: {
      name: "PBKDF2-SHA256",
      iterations: ZHC_WALLET_KDF_ITERATIONS,
    },
    cipher: {
      name: "ZHWalletPrivateKeyCipher-v4",
      iv: encrypted.iv,
      salt: encrypted.salt,
      data: encrypted.encryptedData,
    },
  };
}

export async function decryptWalletBackup(
  backup: WalletBackupEncrypted,
  password: string,
): Promise<WalletBackupPlain> {
  if (
    backup.kdf?.name !== "PBKDF2-SHA256" ||
    backup.kdf.iterations !== ZHC_WALLET_KDF_ITERATIONS ||
    backup.cipher?.name !== "ZHWalletPrivateKeyCipher-v4"
  ) {
    throw new Error("Unsupported encrypted backup format.");
  }
  return parseWalletBackupPlain(
    await decryptZhcWalletSecret(
      backup.cipher.data,
      backup.cipher.iv,
      backup.cipher.salt,
      password,
    ),
  );
}

export function parseWalletBackupPlain(text: string): WalletBackupPlain {
  if (text.length > 50 * 1024 * 1024) throw new Error("Wallet backup is too large.");
  const parsed = JSON.parse(text.trim().replace(/^\uFEFF/u, "")) as Partial<
    WalletBackupPlain
  >;
  if (
    parsed.type !== WALLET_BACKUP_TYPE ||
    parsed.version !== WALLET_BACKUP_VERSION ||
    !Array.isArray(parsed.wallets)
  ) {
    throw new Error("Unsupported wallet backup file.");
  }
  return {
    type: WALLET_BACKUP_TYPE,
    version: WALLET_BACKUP_VERSION,
    encrypted: false,
    exportedAt: String(parsed.exportedAt || ""),
    wallets: normalizeRows(parsed.wallets as WalletBackupRow[]),
  };
}

export async function parseWalletBackup(
  text: string,
  password?: string,
): Promise<WalletBackupPlain> {
  if (text.length > 50 * 1024 * 1024) throw new Error("Wallet backup is too large.");
  const normalized = text.trim().replace(/^\uFEFF/u, "");
  const parsed = JSON.parse(normalized) as Partial<WalletBackupFile>;
  if (
    parsed.type !== WALLET_BACKUP_TYPE ||
    parsed.version !== WALLET_BACKUP_VERSION
  ) {
    throw new Error("Unsupported wallet backup file.");
  }
  if (parsed.encrypted) {
    if (!password) throw new Error("Password is required for encrypted backup.");
    return decryptWalletBackup(parsed as WalletBackupEncrypted, password);
  }
  return parseWalletBackupPlain(normalized);
}

export function walletBackupFileName(
  encrypted: boolean,
  brand = "ZHCASH",
  now = new Date(),
): string {
  const prefix =
    brand
      .trim()
      .toLowerCase()
      .replace(/wallet/giu, "")
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "") || "zhcash";
  const timestamp = now
    .toISOString()
    .replace(/[-:]/gu, "")
    .replace(/\.\d+Z$/u, "Z");
  return `${prefix}-wallet-backup-${timestamp}${encrypted ? ".encrypted" : ""}.json`;
}
