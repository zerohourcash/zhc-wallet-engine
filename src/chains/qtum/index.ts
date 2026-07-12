import {
  ChainAdapterNotImplementedError,
  type ChainBalance,
  type ChainTransferRequest,
  type ChainTransferResult,
  type ChainWallet,
  type WalletChainAdapter,
} from "../types.js";

export const qtumAdapter: WalletChainAdapter = {
  id: "qtum",
  label: "Qtum",
  kind: "utxo",
  createWalletFromSeed(): ChainWallet {
    throw new ChainAdapterNotImplementedError("qtum", "createWalletFromSeed");
  },
  async getBalance(): Promise<ChainBalance> {
    throw new ChainAdapterNotImplementedError("qtum", "getBalance");
  },
  async buildTransfer(_request: ChainTransferRequest): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("qtum", "buildTransfer");
  },
  async broadcast(_rawTx: string): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("qtum", "broadcast");
  },
};
