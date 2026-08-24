import * as bitcoin from "bitcoinjs-lib";
import { Buffer } from "buffer";
import { ECPairFactory, type ECPairInterface } from "ecpair";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { secp256k1 as ecc } from "./ecc.js";
import { SATOSHIS_PER_ZHC } from "./constants.js";
import { ZHC_NETWORK } from "./network.js";
import type { UtxoEntry, Zrc20BalanceRow } from "./types.js";
import {
  ZHC_UTXO_REORG_DEFAULT_BATCH_SIZE,
  ZHC_UTXO_REORG_MAX_BATCH_SIZE,
  ZHC_UTXO_SPLIT_MAX_OUTPUT_COUNT,
} from "./utxoReorgSettings.js";
import {
  DEFAULT_EVM_GAS_LIMIT,
  DEFAULT_EVM_GAS_RESERVE_ZHC,
  EVM_GAS_PRICE_SAT,
} from "./evmGasSettings.js";
import { isImmatureCoinbaseLikeUtxo } from "./utxoSpendability.js";

bitcoin.initEccLib(ecc);

let lazyECPair: ReturnType<typeof ECPairFactory> | null = null;

function getECPair() {
  lazyECPair ??= ECPairFactory(ecc);
  return lazyECPair;
}

export const MIN_RECOMMENDED_FEE_SAT = 10_000_000n; // 0.1 ZHC
export const DEFAULT_FEE_RATE_SAT_PER_KB = 400_000n;
export const ZHC_STANDARD_DUST_SAT = 1_000_000n; // 0.01 ZHC node policy
const DUST_CHANGE_SAT = ZHC_STANDARD_DUST_SAT;
const UINT256_MAX = (1n << 256n) - 1n;
const P2PKH_INPUT_BYTES = 148;
const P2PK_INPUT_BYTES = 114;
const P2PKH_OUTPUT_BYTES = 34;
const CONTRACT_OUTPUT_BYTES = 120;
const TX_OVERHEAD_BYTES = 10;
const MAX_BNB_COINS = 48;
const MAX_BNB_TRIES = 100_000;
const KNAPSACK_PASSES = 1_000;
const OP_SENDER = 0xc4;
const OP_CREATE = 0xc1;
const OP_CALL = 0xc2;

type SpendableScriptType = "p2pkh" | "p2pk";

interface NormalizedUtxo {
  txid: string;
  vout: number;
  valueSat: bigint;
  scriptPubKey: string;
  confirmations: number;
  isStake: boolean;
  scriptType: SpendableScriptType;
  original: UtxoEntry;
}

interface CoinSelectionResult {
  selected: NormalizedUtxo[];
  inputTotalSat: bigint;
  targetSat: bigint;
  feeSat: bigint;
  changeSat: bigint;
  estimatedBytes: number;
}

export interface BuiltTransaction {
  hex: string;
  selectedOutpoints: string[];
  inputTotalSat: number;
  targetSat: number;
  feeSat: number;
  changeSat: number;
  estimatedBytes: number;
  serviceFeeSat?: number;
}

export interface GasFreeZrc20SenderSignature {
  scriptSigHex: string;
  publicKeyHex: string;
}

function trimFixedDecimal(value: string): string {
  const trimmed = value.replace(/\.?0+$/, "");
  return trimmed === "" ? "0" : trimmed;
}

function zhcToSats(value: number | string): bigint {
  const text =
    typeof value === "number"
      ? trimFixedDecimal(value.toFixed(8))
      : value.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new Error(`Invalid ZHC amount: ${text}`);
  }
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > 8) {
    throw new Error("ZHC amount has more than 8 decimal places.");
  }
  const paddedFraction = `${fraction}00000000`.slice(0, 8);
  return BigInt(whole) * SATOSHIS_PER_ZHC + BigInt(paddedFraction);
}

function maxFeeSatFromZhc(value: number | undefined): bigint | undefined {
  if (value === undefined) return undefined;
  const sat = zhcToSats(value);
  if (sat <= 0n) throw new Error("Maximum fee must be greater than zero.");
  return sat;
}

function assertFeeWithinLimit(
  feeSat: bigint,
  maxFeeSat: bigint | undefined,
): void {
  if (maxFeeSat !== undefined && feeSat > maxFeeSat) {
    throw new Error(
      `Estimated fee ${formatZhc(feeSat)} ZHC exceeds maxFeeZhc ${formatZhc(maxFeeSat)} ZHC. Reorganize/split UTXO or raise maxFeeZhc explicitly.`,
    );
  }
}

function contractGas(params: {
  gasContractZhc?: number;
  gasLimit?: number | string;
  gasPrice?: number | string;
}): { gasLimit: number; gasPrice: number; gasSat: bigint } {
  if (params.gasLimit !== undefined || params.gasPrice !== undefined) {
    const gasLimit = Math.floor(
      Number(params.gasLimit ?? DEFAULT_EVM_GAS_LIMIT),
    );
    const gasPrice = Math.floor(Number(params.gasPrice ?? EVM_GAS_PRICE_SAT));
    if (!Number.isFinite(gasLimit) || gasLimit <= 0) {
      throw new Error("Gas Limit must be greater than zero.");
    }
    if (!Number.isFinite(gasPrice) || gasPrice <= 0) {
      throw new Error("Gas Price must be greater than zero.");
    }
    return {
      gasLimit,
      gasPrice,
      gasSat: BigInt(gasLimit) * BigInt(gasPrice),
    };
  }
  const gasPrice = EVM_GAS_PRICE_SAT;
  const gasSat = zhcToSats(
    params.gasContractZhc ?? DEFAULT_EVM_GAS_RESERVE_ZHC,
  );
  if (gasSat <= 0n) throw new Error("Contract gas must be greater than zero.");
  return {
    gasLimit: Math.max(1, Math.floor(Number(gasSat) / gasPrice)),
    gasPrice,
    gasSat,
  };
}

function formatZhc(sats: bigint): string {
  const whole = sats / SATOSHIS_PER_ZHC;
  const fraction = (sats % SATOSHIS_PER_ZHC).toString().padStart(8, "0");
  return trimFixedDecimal(`${whole}.${fraction}`);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function utxoOutpoint(
  utxo: Pick<UtxoEntry, "transactionId" | "outputIndex">,
): string {
  return `${String(utxo.transactionId).toLowerCase()}:${Number(utxo.outputIndex)}`;
}

export function isP2PKH(scriptHex: string | undefined): boolean {
  const h = (scriptHex || "").toLowerCase();
  return h.startsWith("76a914") && h.endsWith("88ac");
}

export function isP2PK(scriptHex: string | undefined): boolean {
  const h = (scriptHex || "").toLowerCase();
  return h.length === 70 && h.startsWith("21") && h.endsWith("ac");
}

function getScriptType(
  scriptHex: string | undefined,
): SpendableScriptType | null {
  if (isP2PKH(scriptHex)) return "p2pkh";
  if (isP2PK(scriptHex)) return "p2pk";
  return null;
}

function inputBytes(utxo: NormalizedUtxo): number {
  return utxo.scriptType === "p2pk" ? P2PK_INPUT_BYTES : P2PKH_INPUT_BYTES;
}

function estimateTxBytes(
  inputs: NormalizedUtxo[],
  outputBytes: number[],
): number {
  return (
    TX_OVERHEAD_BYTES +
    inputs.reduce((sum, input) => sum + inputBytes(input), 0) +
    outputBytes.reduce((sum, output) => sum + output, 0)
  );
}

function normalizeUtxos(utxos: UtxoEntry[]): NormalizedUtxo[] {
  return utxos
    .map((utxo) => {
      const scriptPubKey = (utxo.scriptPubKey || "").toLowerCase();
      const scriptType = getScriptType(scriptPubKey);
      const txid = String(utxo.transactionId || "");
      const vout = Number(utxo.outputIndex);
      const value = Number(utxo.value || 0);
      const confirmations = Number(utxo.confirmations || 0);
      const isStake = Boolean(utxo.isStake);

      if (
        !scriptType ||
        !/^[0-9a-f]{64}$/i.test(txid) ||
        !Number.isInteger(vout) ||
        vout < 0 ||
        !Number.isFinite(value) ||
        value <= 0 ||
        isImmatureCoinbaseLikeUtxo(utxo)
      ) {
        return null;
      }

      return {
        txid,
        vout,
        valueSat: BigInt(Math.round(value)),
        scriptPubKey,
        confirmations,
        isStake,
        scriptType,
        original: utxo,
      };
    })
    .filter((utxo): utxo is NormalizedUtxo => utxo !== null);
}

function feeFloor(userFeeSat: bigint | undefined): bigint {
  if (userFeeSat === undefined) return MIN_RECOMMENDED_FEE_SAT;
  return userFeeSat < MIN_RECOMMENDED_FEE_SAT
    ? MIN_RECOMMENDED_FEE_SAT
    : userFeeSat;
}

function feeForBytes(bytes: number, userFeeSat: bigint | undefined): bigint {
  const byteFee =
    (BigInt(Math.max(1, bytes)) * DEFAULT_FEE_RATE_SAT_PER_KB + 999n) / 1000n;
  const floor = feeFloor(userFeeSat);
  return byteFee > floor ? byteFee : floor;
}

function selectionTotal(coins: NormalizedUtxo[]): bigint {
  return coins.reduce((sum, coin) => sum + coin.valueSat, 0n);
}

function compareSelection(
  current: NormalizedUtxo[] | null,
  candidate: NormalizedUtxo[],
  targetSat: bigint,
): NormalizedUtxo[] {
  if (!current) return candidate;
  const currentWaste = selectionTotal(current) - targetSat;
  const candidateWaste = selectionTotal(candidate) - targetSat;
  if (candidateWaste !== currentWaste) {
    return candidateWaste < currentWaste ? candidate : current;
  }
  if (candidate.length !== current.length) {
    return candidate.length < current.length ? candidate : current;
  }
  return candidate;
}

function selectCoinsBnb(
  coins: NormalizedUtxo[],
  targetSat: bigint,
  costOfChangeSat: bigint,
): NormalizedUtxo[] | null {
  const sorted = [...coins].sort((a, b) => {
    if (a.valueSat === b.valueSat) return b.confirmations - a.confirmations;
    return a.valueSat > b.valueSat ? -1 : 1;
  });
  const suffix: bigint[] = new Array(sorted.length + 1).fill(0n);
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    suffix[i] = suffix[i + 1] + sorted[i].valueSat;
  }

  const upperTarget = targetSat + costOfChangeSat;
  let best: NormalizedUtxo[] | null = null;
  let tries = 0;

  const walk = (
    index: number,
    total: bigint,
    selected: NormalizedUtxo[],
  ): void => {
    tries += 1;
    if (tries > MAX_BNB_TRIES) return;
    if (total >= targetSat) {
      if (total <= upperTarget) {
        best = compareSelection(best, selected, targetSat);
      }
      return;
    }
    if (index >= sorted.length || total + suffix[index] < targetSat) return;

    walk(index + 1, total + sorted[index].valueSat, [
      ...selected,
      sorted[index],
    ]);
    walk(index + 1, total, selected);
  };

  walk(0, 0n, []);
  return best;
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let state = seed || 1;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function approximateBestSubset(
  coins: NormalizedUtxo[],
  targetSat: bigint,
): NormalizedUtxo[] | null {
  let best: NormalizedUtxo[] | null = null;

  for (let pass = 0; pass < KNAPSACK_PASSES; pass += 1) {
    const ordered =
      pass === 0
        ? [...coins].sort((a, b) => {
            if (a.valueSat === b.valueSat)
              return b.confirmations - a.confirmations;
            return a.valueSat > b.valueSat ? -1 : 1;
          })
        : deterministicShuffle(coins, pass);

    const selected: NormalizedUtxo[] = [];
    let total = 0n;
    for (const coin of ordered) {
      if (total >= targetSat) break;
      selected.push(coin);
      total += coin.valueSat;
    }

    if (total >= targetSat) {
      best = compareSelection(best, selected, targetSat);
    }
  }

  return best;
}

function selectCoinsKnapsack(
  coins: NormalizedUtxo[],
  targetSat: bigint,
): NormalizedUtxo[] | null {
  let lowestLarger: NormalizedUtxo | null = null;
  const smaller: NormalizedUtxo[] = [];

  for (const coin of coins) {
    if (coin.valueSat === targetSat) return [coin];
    if (coin.valueSat > targetSat) {
      if (!lowestLarger || coin.valueSat < lowestLarger.valueSat) {
        lowestLarger = coin;
      }
    } else {
      smaller.push(coin);
    }
  }

  const smallerTotal = selectionTotal(smaller);
  if (smallerTotal === targetSat) return smaller;
  if (smallerTotal < targetSat) return lowestLarger ? [lowestLarger] : null;

  const subset = approximateBestSubset(smaller, targetSat);
  if (!subset) return lowestLarger ? [lowestLarger] : null;
  if (!lowestLarger) return subset;

  return compareSelection([lowestLarger], subset, targetSat);
}

function selectOptimalCoins(
  coins: NormalizedUtxo[],
  targetSat: bigint,
  costOfChangeSat: bigint,
): NormalizedUtxo[] | null {
  return (
    (coins.length <= MAX_BNB_COINS
      ? selectCoinsBnb(coins, targetSat, costOfChangeSat)
      : null) ||
    selectCoinsKnapsack(coins, targetSat)
  );
}

function selectCoins(params: {
  utxos: UtxoEntry[];
  paymentSat: bigint;
  feeSat?: bigint;
  maxFeeSat?: bigint;
  outputBytes: number[];
  excludedOutpoints?: Iterable<string>;
}): CoinSelectionResult {
  const excluded = new Set(
    [...(params.excludedOutpoints ?? [])].map((outpoint) =>
      outpoint.toLowerCase(),
    ),
  );
  const spendable = normalizeUtxos(params.utxos).filter(
    (utxo) => !excluded.has(utxoOutpoint(utxo.original)),
  );
  if (spendable.length === 0) {
    throw new Error("No mature spendable P2PKH/P2PK UTXO found.");
  }

  let feeSat = feeFloor(params.feeSat);
  let selected: NormalizedUtxo[] | null = null;
  let inputTotalSat = 0n;
  let changeSat = 0n;
  let actualFeeSat = feeSat;
  let estimatedBytes = 0;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const targetSat = params.paymentSat + feeSat;
    selected = selectOptimalCoins(spendable, targetSat, DUST_CHANGE_SAT);
    if (!selected) break;

    inputTotalSat = selected.reduce((sum, utxo) => sum + utxo.valueSat, 0n);
    const rawChangeSat = inputTotalSat - targetSat;
    changeSat = rawChangeSat >= DUST_CHANGE_SAT ? rawChangeSat : 0n;
    actualFeeSat =
      feeSat + (rawChangeSat >= DUST_CHANGE_SAT ? 0n : rawChangeSat);
    estimatedBytes = estimateTxBytes(selected, [
      ...params.outputBytes,
      ...(changeSat > 0n ? [P2PKH_OUTPUT_BYTES] : []),
    ]);

    const calculatedFeeSat = feeForBytes(estimatedBytes, params.feeSat);
    assertFeeWithinLimit(calculatedFeeSat, params.maxFeeSat);
    if (calculatedFeeSat <= actualFeeSat) break;
    feeSat = calculatedFeeSat;
  }

  if (!selected) {
    const total = spendable.reduce((sum, utxo) => sum + utxo.valueSat, 0n);
    throw new Error(
      `Insufficient funds: ${formatZhc(total)} < ${formatZhc(params.paymentSat + feeSat)} ZHC`,
    );
  }
  assertFeeWithinLimit(actualFeeSat, params.maxFeeSat);

  return {
    selected,
    inputTotalSat,
    targetSat: params.paymentSat + actualFeeSat,
    feeSat: actualFeeSat,
    changeSat,
    estimatedBytes,
  };
}

export function getHexAddressFromZhcAddress(address: string): string {
  const decoded = bitcoin.address.fromBase58Check(address);
  return Buffer.from(decoded.hash).toString("hex");
}

export function buildTokenTransferScript(params: {
  gasLimit: number;
  gasPrice: number;
  dataHex: string;
  contractAddressHex: string;
}): Buffer {
  if (!Number.isInteger(params.gasLimit) || params.gasLimit <= 0) {
    throw new Error("Gas limit must be a positive integer.");
  }
  if (!Number.isInteger(params.gasPrice) || params.gasPrice <= 0) {
    throw new Error("Gas price must be a positive integer.");
  }
  const dataHex = normalizeEvenHex(params.dataHex, "contract data");
  const contractAddressHex = normalizeContractAddressHex(
    params.contractAddressHex,
  );
  return Buffer.concat([
    pushData(Buffer.from(bitcoin.script.number.encode(4))),
    pushData(Buffer.from(bitcoin.script.number.encode(params.gasLimit))),
    pushData(Buffer.from(bitcoin.script.number.encode(params.gasPrice))),
    pushData(Buffer.from(dataHex, "hex")),
    pushData(Buffer.from(contractAddressHex, "hex")),
    Buffer.from([OP_CALL]),
  ]);
}

export function buildContractCreateScript(params: {
  gasLimit: number;
  gasPrice: number;
  dataHex: string;
}): Buffer {
  if (!Number.isInteger(params.gasLimit) || params.gasLimit <= 0) {
    throw new Error("Gas limit must be a positive integer.");
  }
  if (!Number.isInteger(params.gasPrice) || params.gasPrice <= 0) {
    throw new Error("Gas price must be a positive integer.");
  }
  const dataHex = normalizeEvenHex(params.dataHex, "contract bytecode");
  if (!dataHex) throw new Error("Contract bytecode is required.");
  return Buffer.concat([
    pushData(Buffer.from(bitcoin.script.number.encode(4))),
    pushData(Buffer.from(bitcoin.script.number.encode(params.gasLimit))),
    pushData(Buffer.from(bitcoin.script.number.encode(params.gasPrice))),
    pushData(Buffer.from(dataHex, "hex")),
    Buffer.from([OP_CREATE]),
  ]);
}

function buildTransferDataHex(toAddress: string, tokenUnits: bigint): string {
  return abiCallData("transfer(address,uint256)", [
    abiEncodeAddress(toAddress),
    abiEncodeUint256(tokenUnits),
  ]);
}

function pushData(data: Buffer): Buffer {
  if (data.length === 0) return Buffer.from([0]);
  if (data.length < 0x4c) return Buffer.concat([Buffer.from([data.length]), data]);
  if (data.length <= 0xff)
    return Buffer.concat([Buffer.from([0x4c, data.length]), data]);
  if (data.length <= 0xffff) {
    const len = Buffer.alloc(2);
    len.writeUInt16LE(data.length, 0);
    return Buffer.concat([Buffer.from([0x4d]), len, data]);
  }
  throw new Error("Pushdata too large.");
}

function encodeVarInt(value: number): Buffer {
  if (value < 0xfd) return Buffer.from([value]);
  if (value <= 0xffff) {
    const out = Buffer.alloc(3);
    out[0] = 0xfd;
    out.writeUInt16LE(value, 1);
    return out;
  }
  const out = Buffer.alloc(5);
  out[0] = 0xfe;
  out.writeUInt32LE(value, 1);
  return out;
}

export function compactSizeBuffer(data: Buffer): Buffer {
  return Buffer.concat([encodeVarInt(data.length), data]);
}

export function buildOpSenderCallScript(params: {
  senderAddress: string;
  senderScriptSigHex?: string;
  gasLimit: number;
  gasPrice: number;
  dataHex: string;
  contractAddressHex: string;
}): Buffer {
  const senderHash = Buffer.from(
    bitcoin.address.fromBase58Check(params.senderAddress).hash,
  );
  const senderScriptSig = params.senderScriptSigHex
    ? compactSizeBuffer(Buffer.from(params.senderScriptSigHex, "hex"))
    : Buffer.alloc(0);
  return Buffer.concat([
    pushData(Buffer.from(bitcoin.script.number.encode(1))),
    pushData(senderHash),
    pushData(senderScriptSig),
    Buffer.from([OP_SENDER]),
    pushData(Buffer.from(bitcoin.script.number.encode(4))),
    pushData(Buffer.from(bitcoin.script.number.encode(params.gasLimit))),
    pushData(Buffer.from(bitcoin.script.number.encode(params.gasPrice))),
    pushData(Buffer.from(params.dataHex, "hex")),
    pushData(Buffer.from(params.contractAddressHex, "hex")),
    Buffer.from([OP_CALL]),
  ]);
}

export function signGasFreeSenderSighash(
  wifOrHex: string,
  sighashHex: string,
): GasFreeZrc20SenderSignature {
  const keyPair = parsePrivateKey(wifOrHex);
  const sighash = Buffer.from(sighashHex, "hex");
  if (sighash.length !== 32) throw new Error("Invalid gas-free sighash.");
  const signature = bitcoin.script.signature.encode(
    Buffer.from(keyPair.sign(sighash)),
    bitcoin.Transaction.SIGHASH_ALL,
  );
  const scriptSig = Buffer.from(bitcoin.script.compile([
    signature,
    Buffer.from(keyPair.publicKey),
  ]));
  return {
    scriptSigHex: scriptSig.toString("hex"),
    publicKeyHex: Buffer.from(keyPair.publicKey).toString("hex"),
  };
}

export function abiMethodId(signature: string): string {
  return bytesToHex(keccak_256(new TextEncoder().encode(signature))).slice(
    0,
    8,
  );
}

export function abiEncodeUint256(value: bigint | number | string): string {
  const bigintValue =
    typeof value === "bigint" ? value : BigInt(String(value).trim());
  if (bigintValue < 0n) throw new Error("uint256 cannot be negative.");
  if (bigintValue > UINT256_MAX) throw new Error("uint256 overflow.");
  return bigintValue.toString(16).padStart(64, "0");
}

function normalizeEvenHex(value: string, label: string): string {
  const hex = value.replace(/^0x/i, "").toLowerCase();
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/.test(hex)) {
    throw new Error(`Invalid ${label} hex.`);
  }
  return hex;
}

function normalizeContractAddressHex(value: string): string {
  const hex = normalizeEvenHex(value, "contract address");
  if (!/^[0-9a-f]{40}$/.test(hex)) {
    throw new Error("Invalid contract address hex.");
  }
  return hex;
}

export function abiEncodeAddress(address: string): string {
  const hex = address.startsWith("Z")
    ? getHexAddressFromZhcAddress(address)
    : address.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{40}$/.test(hex)) {
    throw new Error("Invalid ABI address.");
  }
  return hex.toLowerCase().padStart(64, "0");
}

export function abiCallData(
  signature: string,
  encodedArgs: string[] = [],
): string {
  const args = encodedArgs.map((arg) => {
    const hex = normalizeEvenHex(arg, "ABI argument");
    if (hex.length !== 64) {
      throw new Error("ABI argument must be exactly 32 bytes.");
    }
    return hex;
  });
  return `${abiMethodId(signature)}${args.join("")}`;
}

export interface DecodedZrc20Transfer {
  selector: string;
  toAddressHex: string;
  amount: bigint;
}

export const ZRC20_TRANSFER_SELECTOR = "a9059cbb";

export function decodeZrc20TransferData(dataHex: string): DecodedZrc20Transfer {
  const data = normalizeEvenHex(dataHex, "ZRC20 transfer data");
  if (data.length !== 8 + 64 + 64) {
    throw new Error(
      "ZRC20 transfer data must contain selector, address and amount only.",
    );
  }
  const selector = data.slice(0, 8);
  if (selector !== ZRC20_TRANSFER_SELECTOR) {
    throw new Error("Unsupported ZRC20 selector.");
  }
  const addressWord = data.slice(8, 72);
  const amountWord = data.slice(72, 136);
  return {
    selector,
    toAddressHex: addressWord.slice(24),
    amount: BigInt(`0x${amountWord}`),
  };
}

function parsePrivateKey(secret: string): ECPairInterface {
  const trimmed = secret.trim();
  try {
    return getECPair().fromWIF(trimmed, ZHC_NETWORK);
  } catch {
    const hex = trimmed.replace(/^0x/i, "");
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error("Invalid WIF or private key hex.");
    }
    return getECPair().fromPrivateKey(Buffer.from(hex, "hex"), {
      compressed: true,
      network: ZHC_NETWORK,
    });
  }
}

function validateTokenDecimals(decimals: number): number {
  const value = Math.floor(Number(decimals));
  if (!Number.isInteger(value) || value < 0 || value > 77) {
    throw new Error("Invalid token decimals.");
  }
  return value;
}

function tokenAmountToUnits(
  amountHuman: number | string,
  decimals: number,
): bigint {
  const safeDecimals = validateTokenDecimals(decimals);
  const normalized =
    typeof amountHuman === "number"
      ? trimFixedDecimal(
          amountHuman.toFixed(Math.min(safeDecimals, 20)),
        )
      : String(amountHuman).trim();
  const [whole, fraction = ""] = normalized.split(".");
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(fraction)) {
    throw new Error("Invalid token amount.");
  }
  if (fraction.length > safeDecimals) {
    throw new Error("Token amount has more decimal places than token decimals.");
  }
  const units = `${whole}${fraction.padEnd(safeDecimals, "0")}`;
  const parsed = BigInt(units || "0");
  if (parsed > UINT256_MAX) throw new Error("Token amount exceeds uint256.");
  return parsed;
}

export function tokenAmountToBaseUnits(
  amountHuman: number | string,
  decimals: number,
): bigint {
  return tokenAmountToUnits(amountHuman, decimals);
}

function addInputs(tx: bitcoin.Transaction, selected: NormalizedUtxo[]): void {
  selected.forEach((utxo) => {
    tx.addInput(Buffer.from(utxo.txid, "hex").reverse(), utxo.vout, 0xffffffff);
  });
}

function addAddressOutput(
  tx: bitcoin.Transaction,
  address: string,
  valueSat: bigint,
): void {
  tx.addOutput(bitcoin.address.toOutputScript(address, ZHC_NETWORK), valueSat);
}

function serviceFeeOutput(params: {
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
}): { address: string; sat: bigint } | null {
  const address = params.serviceFeeAddress?.trim();
  const amount = Number(params.serviceFeeZhc ?? 0);
  if (!address || !Number.isFinite(amount) || amount <= 0) return null;
  validateZhcAddress(address);
  const sat = zhcToSats(amount);
  if (sat < DUST_CHANGE_SAT) {
    throw new Error("Service fee output is below dust.");
  }
  return { address, sat };
}

function addScriptOutput(
  tx: bitcoin.Transaction,
  scriptPubKey: Buffer,
  valueSat: bigint,
): void {
  tx.addOutput(scriptPubKey, valueSat);
}

function signInput(
  tx: bitcoin.Transaction,
  inputIndex: number,
  utxo: NormalizedUtxo,
  keyPair: ECPairInterface,
): void {
  const scriptPubKey = Buffer.from(utxo.scriptPubKey, "hex");
  const hash = tx.hashForSignature(
    inputIndex,
    scriptPubKey,
    bitcoin.Transaction.SIGHASH_ALL,
  );
  const signature = bitcoin.script.signature.encode(
    Buffer.from(keyPair.sign(hash)),
    bitcoin.Transaction.SIGHASH_ALL,
  );

  const scriptSig =
    utxo.scriptType === "p2pk"
      ? bitcoin.script.compile([signature])
      : bitcoin.script.compile([signature, Buffer.from(keyPair.publicKey)]);

  tx.setInputScript(inputIndex, scriptSig);
}

function signInputs(
  tx: bitcoin.Transaction,
  selected: NormalizedUtxo[],
  keyPair: ECPairInterface,
): void {
  selected.forEach((utxo, index) => signInput(tx, index, utxo, keyPair));
}

function newZhcTransaction(): bitcoin.Transaction {
  const tx = new bitcoin.Transaction();
  tx.version = 2;
  return tx;
}

export function keyPairFromSecret(secret: string): ECPairInterface {
  return parsePrivateKey(secret);
}

export function newRandomKeyPair(): ECPairInterface {
  return getECPair().makeRandom({ network: ZHC_NETWORK, compressed: true });
}

export function addressFromKeyPair(pair: ECPairInterface): string {
  const { address } = bitcoin.payments.p2pkh({
    pubkey: Buffer.from(pair.publicKey),
    network: ZHC_NETWORK,
  });
  if (!address) throw new Error("Could not derive ZHC address.");
  return address;
}

export function validateZhcAddress(addr: string): void {
  bitcoin.address.toOutputScript(addr, ZHC_NETWORK);
}

export function buildRawZhcTx(params: {
  wifOrHex: string;
  fromAddress: string;
  toAddress: string;
  amountZhc: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): string {
  return buildRawZhcTxWithMeta(params).hex;
}

export function buildRawZhcTxWithMeta(params: {
  wifOrHex: string;
  fromAddress: string;
  toAddress: string;
  amountZhc: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): BuiltTransaction {
  validateZhcAddress(params.fromAddress);
  validateZhcAddress(params.toAddress);

  const amountSat = zhcToSats(params.amountZhc);
  if (amountSat <= 0n) throw new Error("Amount must be greater than zero.");
  if (amountSat < DUST_CHANGE_SAT) {
    throw new Error("Amount is below the minimum standard ZHC output size.");
  }
  const serviceFee = serviceFeeOutput(params);

  const selection = selectCoins({
    utxos: params.utxos,
    paymentSat: amountSat + (serviceFee?.sat ?? 0n),
    feeSat: params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc),
    maxFeeSat: maxFeeSatFromZhc(params.maxFeeZhc),
    outputBytes: [
      P2PKH_OUTPUT_BYTES,
      ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
    ],
    excludedOutpoints: params.excludedOutpoints,
  });

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selection.selected);
  addAddressOutput(tx, params.toAddress, amountSat);
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  if (selection.changeSat > 0n) {
    addAddressOutput(tx, params.fromAddress, selection.changeSat);
  }
  signInputs(tx, selection.selected, keyPair);
  return {
    hex: tx.toHex(),
    selectedOutpoints: selection.selected.map((utxo) =>
      utxoOutpoint(utxo.original),
    ),
    inputTotalSat: Number(selection.inputTotalSat),
    targetSat: Number(selection.targetSat),
    feeSat: Number(selection.feeSat),
    changeSat: Number(selection.changeSat),
    estimatedBytes: selection.estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}

export function buildRawZhcUtxoReorgTxWithMeta(params: {
  wifOrHex: string;
  address: string;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
  maxInputs?: number;
}): BuiltTransaction {
  validateZhcAddress(params.address);
  const serviceFee = serviceFeeOutput(params);

  const excluded = new Set(
    [...(params.excludedOutpoints ?? [])].map((outpoint) =>
      outpoint.toLowerCase(),
    ),
  );
  const maxInputs = Math.max(
    1,
    Math.min(
      ZHC_UTXO_REORG_MAX_BATCH_SIZE,
      Math.floor(params.maxInputs ?? ZHC_UTXO_REORG_DEFAULT_BATCH_SIZE),
    ),
  );
  const selected = normalizeUtxos(params.utxos)
    .filter((utxo) => !excluded.has(utxoOutpoint(utxo.original)))
    .sort((a, b) => {
      if (a.valueSat === b.valueSat) return b.confirmations - a.confirmations;
      return a.valueSat < b.valueSat ? -1 : 1;
    })
    .slice(0, maxInputs);

  if (selected.length < 2) {
    throw new Error("Not enough spendable UTXO to reorganize.");
  }

  const inputTotalSat = selected.reduce((sum, utxo) => sum + utxo.valueSat, 0n);
  const requestedFeeSat =
    params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc);
  const estimatedBytes = estimateTxBytes(selected, [
    P2PKH_OUTPUT_BYTES,
    ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
  ]);
  const feeSat = feeForBytes(estimatedBytes, requestedFeeSat);
  assertFeeWithinLimit(feeSat, maxFeeSatFromZhc(params.maxFeeZhc));
  const outputSat = inputTotalSat - feeSat - (serviceFee?.sat ?? 0n);
  if (outputSat < DUST_CHANGE_SAT) {
    throw new Error("Selected UTXO total does not cover the recommended fee.");
  }

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selected);
  addAddressOutput(tx, params.address, outputSat);
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  signInputs(tx, selected, keyPair);
  return {
    hex: tx.toHex(),
    selectedOutpoints: selected.map((utxo) => utxoOutpoint(utxo.original)),
    inputTotalSat: Number(inputTotalSat),
    targetSat: Number(outputSat + feeSat + (serviceFee?.sat ?? 0n)),
    feeSat: Number(feeSat),
    changeSat: 0,
    estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}

export function buildRawZhcUtxoSplitTxWithMeta(params: {
  wifOrHex: string;
  address: string;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
  outputCount: number;
}): BuiltTransaction {
  validateZhcAddress(params.address);
  const serviceFee = serviceFeeOutput(params);

  const excluded = new Set(
    [...(params.excludedOutpoints ?? [])].map((outpoint) =>
      outpoint.toLowerCase(),
    ),
  );
  const outputCount = Math.max(
    2,
    Math.min(ZHC_UTXO_SPLIT_MAX_OUTPUT_COUNT, Math.floor(params.outputCount)),
  );
  const selected = normalizeUtxos(params.utxos)
    .filter((utxo) => !excluded.has(utxoOutpoint(utxo.original)))
    .sort((a, b) => {
      if (a.valueSat === b.valueSat) return b.confirmations - a.confirmations;
      return a.valueSat > b.valueSat ? -1 : 1;
    })[0];

  if (!selected) {
    throw new Error("No mature spendable P2PKH/P2PK UTXO found.");
  }

  const requestedFeeSat =
    params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc);
  const estimatedBytes = estimateTxBytes(
    [selected],
    [
      ...Array.from({ length: outputCount }, () => P2PKH_OUTPUT_BYTES),
      ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
    ],
  );
  const feeSat = feeForBytes(estimatedBytes, requestedFeeSat);
  assertFeeWithinLimit(feeSat, maxFeeSatFromZhc(params.maxFeeZhc));
  const outputTotalSat = selected.valueSat - feeSat - (serviceFee?.sat ?? 0n);
  const baseOutputSat = outputTotalSat / BigInt(outputCount);
  const remainderSat = outputTotalSat % BigInt(outputCount);

  if (baseOutputSat < DUST_CHANGE_SAT) {
    throw new Error(
      "Selected UTXO is too small to split into this many spendable outputs.",
    );
  }

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, [selected]);
  for (let index = 0; index < outputCount; index += 1) {
    const outputSat = baseOutputSat + (BigInt(index) < remainderSat ? 1n : 0n);
    addAddressOutput(tx, params.address, outputSat);
  }
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  signInputs(tx, [selected], keyPair);

  return {
    hex: tx.toHex(),
    selectedOutpoints: [utxoOutpoint(selected.original)],
    inputTotalSat: Number(selected.valueSat),
    targetSat: Number(outputTotalSat + feeSat + (serviceFee?.sat ?? 0n)),
    feeSat: Number(feeSat),
    changeSat: 0,
    estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}

export function buildRawZhcFixedOutputsTxWithMeta(params: {
  wifOrHex: string;
  fromAddress: string;
  toAddress: string;
  outputAmountZhc: number;
  outputCount: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): BuiltTransaction {
  validateZhcAddress(params.fromAddress);
  validateZhcAddress(params.toAddress);
  const outputCount = Math.floor(Number(params.outputCount));
  if (!Number.isInteger(outputCount) || outputCount < 1 || outputCount > 100) {
    throw new Error("Output count must be from 1 to 100.");
  }
  const outputSat = zhcToSats(params.outputAmountZhc);
  if (outputSat < DUST_CHANGE_SAT) {
    throw new Error("Output amount is too small.");
  }
  const serviceFee = serviceFeeOutput(params);
  const paymentSat = outputSat * BigInt(outputCount) + (serviceFee?.sat ?? 0n);

  const selection = selectCoins({
    utxos: params.utxos,
    paymentSat,
    feeSat: params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc),
    maxFeeSat: maxFeeSatFromZhc(params.maxFeeZhc),
    outputBytes: [
      ...Array.from({ length: outputCount }, () => P2PKH_OUTPUT_BYTES),
      ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
    ],
    excludedOutpoints: params.excludedOutpoints,
  });

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selection.selected);
  for (let index = 0; index < outputCount; index += 1) {
    addAddressOutput(tx, params.toAddress, outputSat);
  }
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  if (selection.changeSat > 0n) {
    addAddressOutput(tx, params.fromAddress, selection.changeSat);
  }
  signInputs(tx, selection.selected, keyPair);
  return {
    hex: tx.toHex(),
    selectedOutpoints: selection.selected.map((utxo) =>
      utxoOutpoint(utxo.original),
    ),
    inputTotalSat: Number(selection.inputTotalSat),
    targetSat: Number(selection.targetSat),
    feeSat: Number(selection.feeSat),
    changeSat: Number(selection.changeSat),
    estimatedBytes: selection.estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}

export function buildRawConsolidateAllStakeUtxosTx(params: {
  wifOrHex: string;
  fromAddress: string;
  feeZhc?: number;
  maxFeeZhc?: number;
  utxos: UtxoEntry[];
  forceImmatureStake: boolean;
}): string {
  validateZhcAddress(params.fromAddress);

  const selected = normalizeUtxos(
    params.forceImmatureStake
      ? params.utxos.map((utxo) => ({ ...utxo, confirmations: 501 }))
      : params.utxos,
  ).filter((utxo) => utxo.original.isStake);

  if (selected.length === 0) {
    throw new Error("No mature stake UTXO available for consolidation.");
  }

  const requestedFeeSat =
    params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc);
  const estimatedBytes = estimateTxBytes(selected, [P2PKH_OUTPUT_BYTES]);
  const feeSat = feeForBytes(estimatedBytes, requestedFeeSat);
  assertFeeWithinLimit(feeSat, maxFeeSatFromZhc(params.maxFeeZhc));
  const inputTotalSat = selected.reduce((sum, utxo) => sum + utxo.valueSat, 0n);
  const outSat = inputTotalSat - feeSat;
  if (outSat < DUST_CHANGE_SAT) {
    throw new Error("Stake UTXO total does not cover the recommended fee.");
  }

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selected);
  addAddressOutput(tx, params.fromAddress, outSat);
  signInputs(tx, selected, keyPair);
  return tx.toHex();
}

export function buildRawZrc20Tx(params: {
  wifOrHex: string;
  fromAddress: string;
  toAddress: string;
  token: Zrc20BalanceRow;
  amountHuman: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  gasContractZhc: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): string {
  return buildRawZrc20TxWithMeta(params).hex;
}

export function buildRawZrc20TxWithMeta(params: {
  wifOrHex: string;
  fromAddress: string;
  toAddress: string;
  token: Zrc20BalanceRow;
  amountHuman: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  gasContractZhc: number;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): BuiltTransaction {
  validateZhcAddress(params.fromAddress);
  validateZhcAddress(params.toAddress);

  const tokenUnits = tokenAmountToUnits(
    params.amountHuman,
    params.token.decimals,
  );
  if (tokenUnits <= 0n)
    throw new Error("Token amount must be greater than zero.");

  const gasContractSat = zhcToSats(params.gasContractZhc);
  if (gasContractSat <= 0n)
    throw new Error("Contract gas must be greater than zero.");
  const serviceFee = serviceFeeOutput(params);

  const selection = selectCoins({
    utxos: params.utxos,
    paymentSat: gasContractSat + (serviceFee?.sat ?? 0n),
    feeSat: params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc),
    maxFeeSat: maxFeeSatFromZhc(params.maxFeeZhc),
    outputBytes: [
      CONTRACT_OUTPUT_BYTES,
      ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
    ],
    excludedOutpoints: params.excludedOutpoints,
  });

  const dataHex = buildTransferDataHex(params.toAddress, tokenUnits);
  const gasPriceSat = EVM_GAS_PRICE_SAT;
  const gasLimit = Math.max(
    1,
    Math.floor(Number(gasContractSat) / gasPriceSat),
  );
  const scriptPubKey = buildTokenTransferScript({
    gasLimit,
    gasPrice: gasPriceSat,
    dataHex,
    contractAddressHex: params.token.addressHex,
  });

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selection.selected);
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  if (selection.changeSat > 0n) {
    addAddressOutput(tx, params.fromAddress, selection.changeSat);
  }
  addScriptOutput(tx, scriptPubKey, 0n);
  signInputs(tx, selection.selected, keyPair);
  return {
    hex: tx.toHex(),
    selectedOutpoints: selection.selected.map((utxo) =>
      utxoOutpoint(utxo.original),
    ),
    inputTotalSat: Number(selection.inputTotalSat),
    targetSat: Number(selection.targetSat),
    feeSat: Number(selection.feeSat),
    changeSat: Number(selection.changeSat),
    estimatedBytes: selection.estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}

export function buildRawContractCallTx(params: {
  wifOrHex: string;
  fromAddress: string;
  contractAddressHex: string;
  dataHex: string;
  amountZhc?: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  gasContractZhc: number;
  gasLimit?: number | string;
  gasPrice?: number | string;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): string {
  return buildRawContractCallTxWithMeta(params).hex;
}

export function buildRawContractCallTxWithMeta(params: {
  wifOrHex: string;
  fromAddress: string;
  contractAddressHex: string;
  dataHex: string;
  amountZhc?: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  gasContractZhc: number;
  gasLimit?: number | string;
  gasPrice?: number | string;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): BuiltTransaction {
  validateZhcAddress(params.fromAddress);
  const contractHex = normalizeContractAddressHex(params.contractAddressHex);
  const dataHex = normalizeEvenHex(params.dataHex, "contract data");

  const amountSat = zhcToSats(params.amountZhc ?? 0);
  const contractOutputSat = amountSat;
  const gas = contractGas(params);
  const serviceFee = serviceFeeOutput(params);

  const selection = selectCoins({
    utxos: params.utxos,
    paymentSat: contractOutputSat + gas.gasSat + (serviceFee?.sat ?? 0n),
    feeSat: params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc),
    maxFeeSat: maxFeeSatFromZhc(params.maxFeeZhc),
    outputBytes: [
      CONTRACT_OUTPUT_BYTES,
      ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
    ],
    excludedOutpoints: params.excludedOutpoints,
  });

  const scriptPubKey = buildTokenTransferScript({
    gasLimit: gas.gasLimit,
    gasPrice: gas.gasPrice,
    dataHex,
    contractAddressHex: contractHex,
  });

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selection.selected);
  addScriptOutput(tx, scriptPubKey, contractOutputSat);
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  if (selection.changeSat > 0n) {
    addAddressOutput(tx, params.fromAddress, selection.changeSat);
  }
  signInputs(tx, selection.selected, keyPair);
  return {
    hex: tx.toHex(),
    selectedOutpoints: selection.selected.map((utxo) =>
      utxoOutpoint(utxo.original),
    ),
    inputTotalSat: Number(selection.inputTotalSat),
    targetSat: Number(selection.targetSat),
    feeSat: Number(selection.feeSat),
    changeSat: Number(selection.changeSat),
    estimatedBytes: selection.estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}

export function buildRawContractCreateTx(params: {
  wifOrHex: string;
  fromAddress: string;
  dataHex: string;
  amountZhc?: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  gasContractZhc: number;
  gasLimit?: number | string;
  gasPrice?: number | string;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): string {
  return buildRawContractCreateTxWithMeta(params).hex;
}

export function buildRawContractCreateTxWithMeta(params: {
  wifOrHex: string;
  fromAddress: string;
  dataHex: string;
  amountZhc?: number;
  feeZhc?: number;
  maxFeeZhc?: number;
  serviceFeeAddress?: string;
  serviceFeeZhc?: number;
  gasContractZhc: number;
  gasLimit?: number | string;
  gasPrice?: number | string;
  utxos: UtxoEntry[];
  excludedOutpoints?: Iterable<string>;
}): BuiltTransaction {
  validateZhcAddress(params.fromAddress);
  const dataHex = normalizeEvenHex(params.dataHex, "contract bytecode");
  if (!dataHex) throw new Error("Contract bytecode is required.");

  const contractOutputSat = zhcToSats(params.amountZhc ?? 0);
  const gas = contractGas(params);
  const serviceFee = serviceFeeOutput(params);

  const selection = selectCoins({
    utxos: params.utxos,
    paymentSat: contractOutputSat + gas.gasSat + (serviceFee?.sat ?? 0n),
    feeSat: params.feeZhc === undefined ? undefined : zhcToSats(params.feeZhc),
    maxFeeSat: maxFeeSatFromZhc(params.maxFeeZhc),
    outputBytes: [
      CONTRACT_OUTPUT_BYTES + Math.ceil(dataHex.length / 2),
      ...(serviceFee ? [P2PKH_OUTPUT_BYTES] : []),
    ],
    excludedOutpoints: params.excludedOutpoints,
  });

  const scriptPubKey = buildContractCreateScript({
    gasLimit: gas.gasLimit,
    gasPrice: gas.gasPrice,
    dataHex,
  });

  const keyPair = parsePrivateKey(params.wifOrHex);
  const tx = newZhcTransaction();
  addInputs(tx, selection.selected);
  addScriptOutput(tx, scriptPubKey, contractOutputSat);
  if (serviceFee) {
    addAddressOutput(tx, serviceFee.address, serviceFee.sat);
  }
  if (selection.changeSat > 0n) {
    addAddressOutput(tx, params.fromAddress, selection.changeSat);
  }
  signInputs(tx, selection.selected, keyPair);
  return {
    hex: tx.toHex(),
    selectedOutpoints: selection.selected.map((utxo) =>
      utxoOutpoint(utxo.original),
    ),
    inputTotalSat: Number(selection.inputTotalSat),
    targetSat: Number(selection.targetSat),
    feeSat: Number(selection.feeSat),
    changeSat: Number(selection.changeSat),
    estimatedBytes: selection.estimatedBytes,
    serviceFeeSat: serviceFee ? Number(serviceFee.sat) : undefined,
  };
}
