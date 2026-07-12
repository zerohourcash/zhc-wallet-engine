import {
  ChainAdapterNotImplementedError,
  type ChainBalance,
  type ChainTransferRequest,
  type ChainTransferResult,
  type ChainWallet,
  type WalletChainAdapter,
} from "../types.js";

export const tronAdapter: WalletChainAdapter = {
  id: "tron",
  label: "TRON",
  kind: "account",
  createWalletFromSeed(): ChainWallet {
    throw new ChainAdapterNotImplementedError("tron", "createWalletFromSeed");
  },
  async getBalance(): Promise<ChainBalance> {
    throw new ChainAdapterNotImplementedError("tron", "getBalance");
  },
  async buildTransfer(_request: ChainTransferRequest): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("tron", "buildTransfer");
  },
  async broadcast(_rawTx: string): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("tron", "broadcast");
  },
};
