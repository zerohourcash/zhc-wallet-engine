import { Buffer } from "buffer";
import { ECPairFactory } from "ecpair";
import { sha256 } from "@noble/hashes/sha2.js";
import { secp256k1 as ecc } from "./ecc.js";
import { ZHC_NETWORK } from "./network.js";
import {
  addressFromKeyPair,
  compactSizeBuffer,
  keyPairFromSecret,
} from "./tx.js";

let lazyECPair: ReturnType<typeof ECPairFactory> | null = null;

function getECPair() {
  lazyECPair ??= ECPairFactory(ecc);
  return lazyECPair;
}

export interface ZhcSignedMessage {
  address: string;
  publicKey: string;
  signature: string;
  algorithm: "zhcash-message-sha256d-secp256k1-p1363";
}

export function createZhcMessageChallenge(params: {
  address: string;
  origin: string;
  nonce: string;
}): string {
  return [
    "ZSea wallet verification",
    "",
    "Confirm that you control this wallet address.",
    `Address: ${params.address}`,
    `Origin: ${params.origin}`,
    `Nonce: ${params.nonce}`,
  ].join("\n");
}

export function zhcMessageHash(message: string): Buffer {
  const prefix = compactSizeBuffer(
    Buffer.from(ZHC_NETWORK.messagePrefix, "utf8"),
  );
  const body = compactSizeBuffer(Buffer.from(message, "utf8"));
  const first = sha256(Buffer.concat([prefix, body]));
  return Buffer.from(sha256(first));
}

export function signZhcMessage(
  privateKey: string,
  message: string,
): ZhcSignedMessage {
  const keyPair = keyPairFromSecret(privateKey);
  return {
    address: addressFromKeyPair(keyPair),
    publicKey: Buffer.from(keyPair.publicKey).toString("hex"),
    signature: Buffer.from(keyPair.sign(zhcMessageHash(message))).toString(
      "hex",
    ),
    algorithm: "zhcash-message-sha256d-secp256k1-p1363",
  };
}

export function verifyZhcMessageSignature(
  signed: ZhcSignedMessage,
  message: string,
): boolean {
  try {
    if (
      signed.algorithm !== "zhcash-message-sha256d-secp256k1-p1363" ||
      !/^[0-9a-f]{66}(?:[0-9a-f]{64})?$/iu.test(signed.publicKey) ||
      !/^[0-9a-f]{128}$/iu.test(signed.signature)
    ) {
      return false;
    }
    const keyPair = getECPair().fromPublicKey(
      Buffer.from(signed.publicKey, "hex"),
      { network: ZHC_NETWORK },
    );
    if (addressFromKeyPair(keyPair) !== signed.address) return false;
    return keyPair.verify(
      zhcMessageHash(message),
      Buffer.from(signed.signature, "hex"),
    );
  } catch {
    return false;
  }
}
