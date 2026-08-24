import { ECPairFactory } from "ecpair";
import {
  entropyToMnemonic,
  mnemonicToSeedSync,
  validateMnemonic,
} from "@scure/bip39";
import { wordlist as czechWordlist } from "@scure/bip39/wordlists/czech.js";
import { wordlist as englishWordlist } from "@scure/bip39/wordlists/english.js";
import { wordlist as frenchWordlist } from "@scure/bip39/wordlists/french.js";
import { wordlist as italianWordlist } from "@scure/bip39/wordlists/italian.js";
import { wordlist as japaneseWordlist } from "@scure/bip39/wordlists/japanese.js";
import { wordlist as koreanWordlist } from "@scure/bip39/wordlists/korean.js";
import { wordlist as portugueseWordlist } from "@scure/bip39/wordlists/portuguese.js";
import { wordlist as simplifiedChineseWordlist } from "@scure/bip39/wordlists/simplified-chinese.js";
import { wordlist as spanishWordlist } from "@scure/bip39/wordlists/spanish.js";
import { HDKey } from "@scure/bip32";
import { Buffer } from "buffer";
import { secp256k1 as ecc } from "./ecc.js";
import { ZHC_NETWORK } from "./network.js";
import { addressFromKeyPair } from "./tx.js";
import {
  assertManualEntropy,
  manualEntropyToBytes,
  secureSecp256k1PrivateKey,
  secureRandomBytes,
} from "./secureRandom.js";
import { ZHLINK_MNEMONIC_WORDS } from "./zhlinkWords.js";

let lazyECPair: ReturnType<typeof ECPairFactory> | null = null;

function getECPair() {
  lazyECPair ??= ECPairFactory(ecc);
  return lazyECPair;
}

export const ZHC_DEFAULT_DERIVATION_PATH = "m/44'/0'/0'/0/0";
export const ZHLINK_MNEMONIC_WORD_COUNT = 24;
export type Bip39WordCount = 12 | 24;

interface ZhcWalletBase {
  mnemonic: string;
  words: string[];
  privateKeyWif: string;
  address: string;
}

export interface ZhcBip39DerivedWallet extends ZhcWalletBase {
  derivationPath: string;
  mnemonicFormat: "bip39";
}

export interface ZhcZhlinkDerivedWallet extends ZhcWalletBase {
  derivationPath?: undefined;
  mnemonicFormat: "zhlink";
}

export type ZhcDerivedWallet =
  | ZhcBip39DerivedWallet
  | ZhcZhlinkDerivedWallet;

export interface GenerateBip39ZhcWalletOptions {
  derivationPath?: string;
  manualEntropy?: string;
}

const ZHLINK_WORD_SET = new Set(ZHLINK_MNEMONIC_WORDS);
const BIP39_WORDLISTS = [
  englishWordlist,
  spanishWordlist,
  frenchWordlist,
  italianWordlist,
  portugueseWordlist,
  czechWordlist,
  koreanWordlist,
  japaneseWordlist,
  simplifiedChineseWordlist,
] as const;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function findBip39Wordlist(mnemonic: string): readonly string[] | undefined {
  return BIP39_WORDLISTS.find((wordlist) =>
    validateMnemonic(mnemonic, wordlist),
  );
}

export function normalizeMnemonicPhrase(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isValidBip39Mnemonic(mnemonic: string): boolean {
  return findBip39Wordlist(normalizeMnemonicPhrase(mnemonic)) !== undefined;
}

export function generateBip39ZhcWallet(
  wordCount?: Bip39WordCount,
  derivationPath?: string,
): ZhcBip39DerivedWallet;
export function generateBip39ZhcWallet(
  wordCount?: Bip39WordCount,
  options?: GenerateBip39ZhcWalletOptions,
): ZhcBip39DerivedWallet;
export function generateBip39ZhcWallet(
  wordCount: Bip39WordCount = 12,
  derivationPathOrOptions:
    | string
    | GenerateBip39ZhcWalletOptions = ZHC_DEFAULT_DERIVATION_PATH,
): ZhcBip39DerivedWallet {
  const options =
    typeof derivationPathOrOptions === "string"
      ? { derivationPath: derivationPathOrOptions }
      : derivationPathOrOptions;
  const derivationPath =
    options.derivationPath ?? ZHC_DEFAULT_DERIVATION_PATH;
  const strengthByWordCount: Record<Bip39WordCount, 128 | 256> = {
    12: 128,
    24: 256,
  };
  const strength = strengthByWordCount[wordCount];
  const normalizedManualEntropy = options.manualEntropy
    ? assertManualEntropy(options.manualEntropy)
    : undefined;
  const entropyBytes = normalizedManualEntropy
    ? manualEntropyToBytes(
        `${normalizedManualEntropy}:bip39-zhc:${wordCount}`,
        strength / 8,
      )
    : secureRandomBytes(strength / 8);
  const mnemonic = entropyToMnemonic(entropyBytes, englishWordlist);
  return deriveBip39ZhcWallet(mnemonic, derivationPath);
}

export function deriveBip39ZhcWallet(
  mnemonic: string,
  derivationPath = ZHC_DEFAULT_DERIVATION_PATH,
): ZhcBip39DerivedWallet {
  const normalized = normalizeMnemonicPhrase(mnemonic);
  if (!findBip39Wordlist(normalized)) {
    throw new Error("Invalid BIP39 mnemonic.");
  }
  const seed = mnemonicToSeedSync(normalized);
  const root = HDKey.fromMasterSeed(seed);
  const child = root.derive(derivationPath);
  const sk = child.privateKey;
  if (!sk) throw new Error("Could not derive private key.");
  return walletFromPrivateKeyHex(
    normalized,
    "bip39",
    bytesToHex(sk),
    derivationPath,
  );
}

export function generateZhcWallet24(options?: {
  manualEntropy?: string;
}): ZhcZhlinkDerivedWallet {
  const privateKey = secureSecp256k1PrivateKey(options?.manualEntropy);
  const privateKeyHex = bytesToHex(privateKey);
  const mnemonic = zhlinkMnemonicFromPrivateKeyHex(privateKeyHex);
  return walletFromPrivateKeyHex(mnemonic, "zhlink", privateKeyHex);
}

export function deriveZhcWalletFromMnemonic(
  mnemonic: string,
  derivationPath = ZHC_DEFAULT_DERIVATION_PATH,
): ZhcDerivedWallet {
  const normalized = normalizeMnemonicPhrase(mnemonic);
  if (!normalized) throw new Error("Mnemonic must not be empty.");
  if (isValidBip39Mnemonic(normalized)) {
    return deriveBip39ZhcWallet(normalized, derivationPath);
  }
  return deriveZhcWalletFromLegacyMnemonic(normalized);
}

export function deriveZhcWalletFromLegacyMnemonic(
  mnemonic: string,
): ZhcZhlinkDerivedWallet {
  const normalized = normalizeMnemonicPhrase(mnemonic);
  if (!isZhlinkMnemonic(normalized)) {
    throw new Error("Invalid legacy ZHLink mnemonic.");
  }
  return walletFromPrivateKeyHex(
    normalized,
    "zhlink",
    privateKeyHexFromZhlinkMnemonic(normalized),
  );
}

export function isZhlinkMnemonic(mnemonic: string): boolean {
  const words = normalizeMnemonicPhrase(mnemonic).split(" ");
  return (
    words.length === ZHLINK_MNEMONIC_WORD_COUNT &&
    words.length % 3 === 0 &&
    words.every((word) => ZHLINK_WORD_SET.has(word))
  );
}

export function zhlinkMnemonicFromPrivateKeyHex(hexKey: string): string {
  const cleanHex = hexKey.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/u.test(cleanHex)) {
    throw new Error("Invalid private key hex.");
  }
  const wordCount = ZHLINK_MNEMONIC_WORDS.length;
  const result: string[] = [];
  for (let index = 0; index < cleanHex.length; index += 8) {
    const value = Number.parseInt(cleanHex.slice(index, index + 8), 16);
    const word1 = value % wordCount;
    const word2 = (Math.floor(value / wordCount) + word1) % wordCount;
    const word3 =
      (Math.floor(value / wordCount / wordCount) + word2) % wordCount;
    result.push(
      ZHLINK_MNEMONIC_WORDS[word1],
      ZHLINK_MNEMONIC_WORDS[word2],
      ZHLINK_MNEMONIC_WORDS[word3],
    );
  }
  return result.join(" ");
}

export function privateKeyHexFromZhlinkMnemonic(mnemonic: string): string {
  const words = normalizeMnemonicPhrase(mnemonic).split(" ");
  if (!isZhlinkMnemonic(words.join(" "))) {
    throw new Error("Invalid legacy ZHLink mnemonic.");
  }
  const wordCount = ZHLINK_MNEMONIC_WORDS.length;
  let privateKeyHex = "";
  for (let index = 0; index < words.length; index += 3) {
    const word1 = ZHLINK_MNEMONIC_WORDS.indexOf(words[index]) % wordCount;
    const word2 = ZHLINK_MNEMONIC_WORDS.indexOf(words[index + 1]) % wordCount;
    const word3 = ZHLINK_MNEMONIC_WORDS.indexOf(words[index + 2]) % wordCount;
    const value =
      word1 +
      wordCount * ((word2 - word1 + wordCount) % wordCount) +
      wordCount * wordCount * ((word3 - word2 + wordCount) % wordCount);
    privateKeyHex += value.toString(16).padStart(8, "0");
  }
  return privateKeyHex;
}

function walletFromPrivateKeyHex(
  mnemonic: string,
  mnemonicFormat: "bip39",
  privateKeyHex: string,
  derivationPath: string,
): ZhcBip39DerivedWallet;
function walletFromPrivateKeyHex(
  mnemonic: string,
  mnemonicFormat: "zhlink",
  privateKeyHex: string,
  derivationPath?: undefined,
): ZhcZhlinkDerivedWallet;
function walletFromPrivateKeyHex(
  mnemonic: string,
  mnemonicFormat: ZhcDerivedWallet["mnemonicFormat"],
  privateKeyHex: string,
  derivationPath?: string,
): ZhcDerivedWallet {
  const pair = getECPair().fromPrivateKey(Buffer.from(privateKeyHex, "hex"), {
    compressed: true,
    network: ZHC_NETWORK,
  });
  const base = {
    mnemonic,
    words: mnemonic.split(" "),
    privateKeyWif: pair.toWIF(),
    address: addressFromKeyPair(pair),
  };
  if (mnemonicFormat === "bip39") {
    if (!derivationPath) throw new Error("BIP39 derivation path is required.");
    return { ...base, derivationPath, mnemonicFormat };
  }
  return { ...base, mnemonicFormat };
}
