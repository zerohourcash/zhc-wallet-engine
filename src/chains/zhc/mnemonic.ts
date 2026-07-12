import { ECPairFactory } from "ecpair";
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist as englishWordlist } from "@scure/bip39/wordlists/english.js";
import { HDKey } from "@scure/bip32";
import { Buffer } from "buffer";
import { secp256k1 as ecc } from "./ecc.js";
import { ZHC_NETWORK } from "./network.js";
import { addressFromKeyPair } from "./tx.js";

let lazyECPair: ReturnType<typeof ECPairFactory> | null = null;

function getECPair() {
  lazyECPair ??= ECPairFactory(ecc);
  return lazyECPair;
}

export const ZHC_DEFAULT_DERIVATION_PATH = "m/44'/0'/0'/0/0";
export type Bip39WordCount = 12 | 24;

export interface ZhcDerivedWallet {
  mnemonic: string;
  words: string[];
  privateKeyWif: string;
  address: string;
  derivationPath: string;
  mnemonicFormat: "bip39";
}

export function normalizeMnemonicPhrase(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isValidBip39Mnemonic(mnemonic: string): boolean {
  return validateMnemonic(normalizeMnemonicPhrase(mnemonic), englishWordlist);
}

export function generateBip39ZhcWallet(
  wordCount: Bip39WordCount = 12,
  derivationPath = ZHC_DEFAULT_DERIVATION_PATH,
): ZhcDerivedWallet {
  const strengthByWordCount: Record<Bip39WordCount, 128 | 256> = {
    12: 128,
    24: 256,
  };
  return deriveBip39ZhcWallet(
    generateMnemonic(englishWordlist, strengthByWordCount[wordCount]),
    derivationPath,
  );
}

export function deriveBip39ZhcWallet(
  mnemonic: string,
  derivationPath = ZHC_DEFAULT_DERIVATION_PATH,
): ZhcDerivedWallet {
  const normalized = normalizeMnemonicPhrase(mnemonic);
  if (!validateMnemonic(normalized, englishWordlist)) {
    throw new Error("Invalid BIP39 mnemonic.");
  }
  const seed = mnemonicToSeedSync(normalized);
  const root = HDKey.fromMasterSeed(seed);
  const child = root.derive(derivationPath);
  const sk = child.privateKey;
  if (!sk) throw new Error("Could not derive private key.");
  const pair = getECPair().fromPrivateKey(Buffer.from(sk), {
    compressed: true,
    network: ZHC_NETWORK,
  });
  return {
    mnemonic: normalized,
    words: normalized.split(" "),
    privateKeyWif: pair.toWIF(),
    address: addressFromKeyPair(pair),
    derivationPath,
    mnemonicFormat: "bip39",
  };
}
