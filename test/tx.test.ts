/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import * as bitcoin from "bitcoinjs-lib";
import { ZHC_NETWORK } from "../src/chains/zhc/network.js";
import {
  abiCallData,
  abiEncodeAddress,
  abiEncodeUint256,
  abiMethodId,
  addressFromKeyPair,
  buildRawContractCallTxWithMeta,
  buildRawContractCreateTxWithMeta,
  buildRawZrc20TxWithMeta,
  buildRawZhcFixedOutputsTxWithMeta,
  buildRawZhcUtxoReorgTxWithMeta,
  buildRawZhcUtxoSplitTxWithMeta,
  buildRawZhcTx,
  buildRawZhcTxWithMeta,
  keyPairFromSecret,
  newRandomKeyPair,
  validateZhcAddress,
} from "../src/chains/zhc/tx.js";
import type { UtxoEntry } from "../src/chains/zhc/types.js";

const ZHC_SERVICE_FEE_ADDRESS = "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi";
const ZHC_SERVICE_FEE_AMOUNT = 0.5;

describe("zhc/tx", () => {
  const scriptPubKeyFor = (address: string) =>
    Buffer.from(bitcoin.address.toOutputScript(address, ZHC_NETWORK)).toString(
      "hex",
    );

  it("generates a stable base58 address from a key pair", () => {
    const kp = newRandomKeyPair();
    const a1 = addressFromKeyPair(kp);
    const a2 = addressFromKeyPair(kp);
    expect(a1).toBe(a2);
    expect(a1.length).toBeGreaterThan(20);
    expect(() => validateZhcAddress(a1)).not.toThrow();
  });

  it("imports WIF keys round-trip", () => {
    const kp = newRandomKeyPair();
    const kp2 = keyPairFromSecret(kp.toWIF());
    expect(addressFromKeyPair(kp2)).toBe(addressFromKeyPair(kp));
  });

  it("rejects invalid addresses", () => {
    expect(() => validateZhcAddress("not-an-address")).toThrow();
  });

  it("uses at least 0.1 ZHC fee and picks the smallest sufficient UTXO", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = [
      {
        transactionId: "1".repeat(64),
        outputIndex: 0,
        value: 200_000_000,
        scriptPubKey,
        confirmations: 10,
        isStake: false,
      },
      {
        transactionId: "2".repeat(64),
        outputIndex: 1,
        value: 120_000_000,
        scriptPubKey,
        confirmations: 10,
        isStake: false,
      },
    ];

    const hex = buildRawZhcTx({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 1,
      feeZhc: 0.001,
      utxos,
    });

    const tx = bitcoin.Transaction.fromHex(hex);
    const outputTotal = tx.outs.reduce((sum, out) => sum + out.value, 0n);
    expect(tx.ins).toHaveLength(1);
    expect(120_000_000n - outputTotal).toBe(10_000_000n);
  });

  it("builds and signs a deterministic fixed P2PKH spend", () => {
    const keyPair = keyPairFromSecret("01".padStart(64, "0"));
    const wif = keyPair.toWIF();
    const fromAddress = addressFromKeyPair(keyPair);
    const toAddress = "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi";
    const scriptPubKey = scriptPubKeyFor(fromAddress);

    const tx = buildRawZhcTxWithMeta({
      wifOrHex: wif,
      fromAddress,
      toAddress,
      amountZhc: 1,
      feeZhc: 0.1,
      utxos: [
        {
          transactionId:
            "ba25602d59f95af604820152c4f1815d62288a760385d79d23a88ec14c815eba",
          outputIndex: 0,
          value: 110_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });

    const decoded = bitcoin.Transaction.fromHex(tx.hex);
    expect(decoded.ins).toHaveLength(1);
    expect(decoded.outs).toHaveLength(1);
    expect(tx.inputTotalSat).toBe(110_000_000);
    expect(tx.feeSat).toBe(10_000_000);
    expect(tx.selectedOutpoints).toEqual([
      "ba25602d59f95af604820152c4f1815d62288a760385d79d23a88ec14c815eba:0",
    ]);
    expect(tx.changeSat).toBe(0);
  });

  it("prefers an exact multi-UTXO target over a larger single coin", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = [
      {
        transactionId: "a".repeat(64),
        outputIndex: 0,
        value: 210_000_000,
        scriptPubKey,
        confirmations: 10,
        isStake: false,
      },
      {
        transactionId: "b".repeat(64),
        outputIndex: 0,
        value: 60_000_000,
        scriptPubKey,
        confirmations: 10,
        isStake: false,
      },
      {
        transactionId: "c".repeat(64),
        outputIndex: 0,
        value: 50_000_000,
        scriptPubKey,
        confirmations: 10,
        isStake: false,
      },
    ];

    const tx = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 1,
      feeZhc: 0.1,
      utxos,
    });

    expect(tx.selectedOutpoints.sort()).toEqual([
      `${"b".repeat(64)}:0`,
      `${"c".repeat(64)}:0`,
    ]);
    expect(tx.changeSat).toBe(0);
  });

  it("adds a separate service fee output to ZHC sends when requested", () => {
    const kp = newRandomKeyPair();
    const fromAddress = addressFromKeyPair(kp);
    const toAddress = "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi";
    const scriptPubKey = scriptPubKeyFor(fromAddress);

    const built = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress,
      toAddress,
      amountZhc: 1,
      feeZhc: 0.1,
      serviceFeeAddress: ZHC_SERVICE_FEE_ADDRESS,
      serviceFeeZhc: ZHC_SERVICE_FEE_AMOUNT,
      utxos: [
        {
          transactionId: "1".repeat(64),
          outputIndex: 0,
          value: 200_000_000,
          scriptPubKey,
          confirmations: 10,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);
    const serviceScript = bitcoin.address.toOutputScript(
      ZHC_SERVICE_FEE_ADDRESS,
      ZHC_NETWORK,
    );

    expect(built.serviceFeeSat).toBe(50_000_000);
    expect(
      tx.outs.some(
        (output) =>
          output.value === 50_000_000n &&
          Buffer.from(output.script).equals(serviceScript),
      ),
    ).toBe(true);
  });

  it("raises the fee above 0.1 ZHC for very large transactions", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = Array.from({ length: 180 }, (_, index) => ({
      transactionId: (index + 1).toString(16).padStart(64, "0"),
      outputIndex: 0,
      value: 1_000_000,
      scriptPubKey,
      confirmations: 10,
      isStake: false,
    }));

    const tx = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 1.69,
      feeZhc: 0.001,
      utxos,
    });

    expect(tx.selectedOutpoints).toHaveLength(180);
    expect(tx.estimatedBytes).toBeGreaterThan(25_000);
    expect(tx.feeSat).toBeGreaterThan(10_000_000);
  });

  it("excludes reserved outpoints for independent pending transactions", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = [1, 2, 3].map((n) => ({
      transactionId: String(n).repeat(64),
      outputIndex: 0,
      value: 120_000_000,
      scriptPubKey,
      confirmations: 12,
      isStake: false,
    }));

    const first = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 1,
      feeZhc: 0.1,
      utxos,
    });
    const second = buildRawZhcTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: address,
      amountZhc: 1,
      feeZhc: 0.1,
      utxos,
      excludedOutpoints: first.selectedOutpoints,
    });

    expect(first.selectedOutpoints).toHaveLength(1);
    expect(second.selectedOutpoints).toHaveLength(1);
    expect(second.selectedOutpoints[0]).not.toBe(first.selectedOutpoints[0]);
  });

  it("reorganizes up to 100 smallest UTXO into one self output", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = Array.from({ length: 150 }, (_, index) => ({
      transactionId: (index + 1).toString(16).padStart(64, "0"),
      outputIndex: 0,
      value: (index + 1) * 1_000_000,
      scriptPubKey,
      confirmations: 10,
      isStake: false,
    }));

    const built = buildRawZhcUtxoReorgTxWithMeta({
      wifOrHex: kp.toWIF(),
      address,
      feeZhc: 0.1,
      utxos,
      maxInputs: 100,
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(built.selectedOutpoints).toHaveLength(100);
    expect(tx.ins).toHaveLength(100);
    expect(tx.outs).toHaveLength(1);
    expect(built.selectedOutpoints[0]).toBe(`${"1".padStart(64, "0")}:0`);
    expect(built.selectedOutpoints[99]).toBe(`${"64".padStart(64, "0")}:0`);
    expect(tx.outs[0].value).toBe(BigInt(built.inputTotalSat - built.feeSat));
  });

  it("allows UTXO reorg batches up to 500 inputs", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = Array.from({ length: 600 }, (_, index) => ({
      transactionId: (index + 1).toString(16).padStart(64, "0"),
      outputIndex: 0,
      value: 1_000_000,
      scriptPubKey,
      confirmations: 10,
      isStake: false,
    }));

    const built = buildRawZhcUtxoReorgTxWithMeta({
      wifOrHex: kp.toWIF(),
      address,
      feeZhc: 0.1,
      utxos,
      maxInputs: 999,
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(built.selectedOutpoints).toHaveLength(500);
    expect(tx.ins).toHaveLength(500);
    expect(tx.outs).toHaveLength(1);
  });

  it("splits the largest UTXO into the requested number of self outputs", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const largestTxid = "c".repeat(64);
    const utxos: UtxoEntry[] = [
      {
        transactionId: "a".repeat(64),
        outputIndex: 0,
        value: 5_000_000_000,
        scriptPubKey,
        confirmations: 10,
        isStake: false,
      },
      {
        transactionId: largestTxid,
        outputIndex: 1,
        value: 100_000_000_000,
        scriptPubKey,
        confirmations: 20,
        isStake: false,
      },
    ];

    const built = buildRawZhcUtxoSplitTxWithMeta({
      wifOrHex: kp.toWIF(),
      address,
      feeZhc: 0.1,
      utxos,
      outputCount: 25,
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(built.selectedOutpoints).toEqual([`${largestTxid}:1`]);
    expect(tx.ins).toHaveLength(1);
    expect(tx.outs).toHaveLength(25);
    expect(
      tx.outs.reduce((sum, output) => sum + Number(output.value), 0),
    ).toBe(built.inputTotalSat - built.feeSat);
  });

  it("keeps service fee outside split self outputs", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);

    const built = buildRawZhcUtxoSplitTxWithMeta({
      wifOrHex: kp.toWIF(),
      address,
      feeZhc: 0.1,
      serviceFeeAddress: ZHC_SERVICE_FEE_ADDRESS,
      serviceFeeZhc: ZHC_SERVICE_FEE_AMOUNT,
      utxos: [
        {
          transactionId: "d".repeat(64),
          outputIndex: 0,
          value: 10_060_000_000,
          scriptPubKey,
          confirmations: 20,
          isStake: false,
        },
      ],
      outputCount: 100,
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);
    const serviceScript = bitcoin.address.toOutputScript(
      ZHC_SERVICE_FEE_ADDRESS,
      ZHC_NETWORK,
    );

    expect(tx.outs).toHaveLength(101);
    expect(built.serviceFeeSat).toBe(50_000_000);
    expect(
      tx.outs.filter((output) => Buffer.from(output.script).equals(serviceScript)),
    ).toHaveLength(1);
  });

  it("builds fixed 1 ZHC gift ticket outputs to the admin address", () => {
    const kp = newRandomKeyPair();
    const fromAddress = addressFromKeyPair(kp);
    const adminAddress = "ZMrtA795MCYM1GsvHdsFGJdvjY2uzGbrei";
    const scriptPubKey = scriptPubKeyFor(fromAddress);

    const built = buildRawZhcFixedOutputsTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress,
      toAddress: adminAddress,
      outputAmountZhc: 1,
      outputCount: 3,
      feeZhc: 0.1,
      utxos: [
        {
          transactionId: "e".repeat(64),
          outputIndex: 0,
          value: 500_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);
    const adminScript = bitcoin.address.toOutputScript(
      adminAddress,
      ZHC_NETWORK,
    );
    const fromScript = bitcoin.address.toOutputScript(
      fromAddress,
      ZHC_NETWORK,
    );

    expect(tx.ins).toHaveLength(1);
    expect(
      tx.outs.filter(
        (output) =>
          Buffer.from(output.script).equals(adminScript) &&
          output.value === 100_000_000n,
      ),
    ).toHaveLength(3);
    expect(
      tx.outs.some(
        (output) =>
          Buffer.from(output.script).equals(fromScript) &&
          output.value === 190_000_000n,
      ),
    ).toBe(true);
    expect(built.changeSat).toBe(190_000_000);
    expect(built.feeSat).toBe(10_000_000);
  });

  it("builds ZRC20 transfers from dusty wallets without recursive stack overflow", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const utxos: UtxoEntry[] = Array.from({ length: 600 }, (_, index) => ({
      transactionId: (index + 1).toString(16).padStart(64, "0"),
      outputIndex: 0,
      value: 100_000,
      scriptPubKey,
      confirmations: 10,
      isStake: false,
    }));

    const built = buildRawZrc20TxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi",
      token: {
        address: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
        addressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
        name: "USDZ",
        symbol: "USDZ",
        decimals: 8,
        balance: "100000000",
      },
      amountHuman: 1,
      feeZhc: 0.1,
      gasContractZhc: 0.1,
      utxos,
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(tx.ins.length).toBeGreaterThan(1);
    expect(built.selectedOutpoints.length).toBe(tx.ins.length);
    expect(tx.outs).toHaveLength(1);
    expect(tx.outs[0].value).toBe(0n);
  });

  it("does not create ZRC20 change below the node dust threshold", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const built = buildRawZrc20TxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      toAddress: "ZGqDPGCds5CBRHLZZCnYWsYWYPF3i9NCvi",
      token: {
        address: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
        addressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
        name: "USDZ",
        symbol: "USDZ",
        decimals: 8,
        balance: 100_000_000,
      },
      amountHuman: 1,
      feeZhc: 0.1,
      gasContractZhc: 0.1,
      utxos: [
        {
          transactionId: "a".repeat(64),
          outputIndex: 0,
          value: 20_339_280,
          scriptPubKey,
          confirmations: 30,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(built.changeSat).toBe(0);
    expect(built.feeSat).toBe(10_339_280);
    expect(tx.outs).toHaveLength(1);
    expect(tx.outs[0].value).toBe(0n);
  });

  it("keeps zero-value contract calls at output value 0", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const built = buildRawContractCallTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      contractAddressHex: "a48d0ee7365ce1add8e595de4d54344239f8ca28",
      dataHex: abiCallData("burn(uint256)", [abiEncodeUint256(1n)]),
      amountZhc: 0,
      feeZhc: 0.1,
      gasContractZhc: 0.4,
      utxos: [
        {
          transactionId: "d".repeat(64),
          outputIndex: 0,
          value: 100_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(tx.outs).toHaveLength(2);
    expect(tx.outs[0].value).toBe(0n);
    expect(Buffer.from(tx.outs[0].script).toString("hex")).toMatch(/c2$/u);
  });

  it("keeps native-value DeFi calls at the requested output value", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const built = buildRawContractCallTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      contractAddressHex: "e66c1aeba394ccda63c7644d68b4c771ef6548d9",
      dataHex: abiCallData("registrate(address)", [
        abiEncodeAddress("ZF8xrYQFkfW2YYuWb6UWhY57TXLt6sgobZ"),
      ]),
      amountZhc: 1,
      feeZhc: 0.1,
      gasContractZhc: 0.4,
      utxos: [
        {
          transactionId: "e".repeat(64),
          outputIndex: 0,
          value: 200_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(tx.outs).toHaveLength(2);
    expect(tx.outs[0].value).toBe(100_000_000n);
    expect(Buffer.from(tx.outs[0].script).toString("hex")).toMatch(/c2$/u);
  });

  it("builds node-style OP_CALL receive scripts with 00 calldata first", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const contractAddressHex = "e66c1aeba394ccda63c7644d68b4c771ef6548d9";
    const built = buildRawContractCallTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      contractAddressHex,
      dataHex: "00",
      amountZhc: 0.01,
      feeZhc: 0.1,
      gasContractZhc: 1,
      gasLimit: 2_500_000,
      gasPrice: 40,
      utxos: [
        {
          transactionId: "f".repeat(64),
          outputIndex: 0,
          value: 200_000_000,
          scriptPubKey,
          confirmations: 10,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(tx.outs[0].value).toBe(1_000_000n);
    expect(Buffer.from(tx.outs[0].script).toString("hex")).toBe(
      `010403a025260128010014${contractAddressHex}c2`,
    );
  });

  it("encodes EVM-compatible contract call data", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);

    expect(abiMethodId("transfer(address,uint256)")).toBe("a9059cbb");
    expect(abiCallData("burn(uint256)", [abiEncodeUint256(1n)])).toBe(
      `${abiMethodId("burn(uint256)")}${"0".repeat(63)}1`,
    );
    expect(
      abiCallData("registrate(address)", [abiEncodeAddress(address)]),
    ).toMatch(/^[0-9a-f]{72}$/);
  });

  it("builds an OP_CREATE contract deployment transaction", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const built = buildRawContractCreateTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      dataHex: "6080604052",
      feeZhc: 0.1,
      gasContractZhc: 0.1,
      utxos: [
        {
          transactionId: "9".repeat(64),
          outputIndex: 0,
          value: 100_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(tx.outs).toHaveLength(2);
    expect(tx.outs[0].value).toBe(0n);
    expect(Buffer.from(tx.outs[0].script).toString("hex")).toMatch(/c1$/u);
    expect(built.selectedOutpoints).toEqual([`${"9".repeat(64)}:0`]);
  });

  it("keeps native-value contract deployments at the requested output value", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const built = buildRawContractCreateTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      dataHex: "6080604052",
      amountZhc: 1,
      feeZhc: 0.1,
      gasContractZhc: 0.1,
      utxos: [
        {
          transactionId: "7".repeat(64),
          outputIndex: 0,
          value: 200_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);

    expect(tx.outs).toHaveLength(2);
    expect(tx.outs[0].value).toBe(100_000_000n);
    expect(Buffer.from(tx.outs[0].script).toString("hex")).toMatch(/c1$/u);
  });

  it("uses explicit node-style gasLimit and gasPrice for contract scripts", () => {
    const kp = newRandomKeyPair();
    const address = addressFromKeyPair(kp);
    const scriptPubKey = scriptPubKeyFor(address);
    const built = buildRawContractCreateTxWithMeta({
      wifOrHex: kp.toWIF(),
      fromAddress: address,
      dataHex: "6080604052",
      feeZhc: 0.1,
      gasContractZhc: 1,
      gasLimit: 123456,
      gasPrice: 77,
      utxos: [
        {
          transactionId: "8".repeat(64),
          outputIndex: 0,
          value: 100_000_000,
          scriptPubKey,
          confirmations: 10,
          isStake: false,
        },
      ],
    });
    const tx = bitcoin.Transaction.fromHex(built.hex);
    const asm = bitcoin.script.toASM(Buffer.from(tx.outs[0].script));

    expect(asm).toContain("40e201");
    expect(asm).toContain("4d");
    expect(Buffer.from(tx.outs[0].script).toString("hex")).toMatch(/c1$/u);
  });
});
