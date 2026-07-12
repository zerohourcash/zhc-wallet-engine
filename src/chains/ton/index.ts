import {
  ChainAdapterNotImplementedError,
  type ChainBalance,
  type ChainTransferRequest,
  type ChainTransferResult,
  type ChainWallet,
  type WalletChainAdapter,
} from "../types.js";

export const tonAdapter: WalletChainAdapter = {
  id: "ton",
  label: "TON",
  kind: "ton",
  createWalletFromSeed(): ChainWallet {
    throw new ChainAdapterNotImplementedError("ton", "createWalletFromSeed");
  },
  async getBalance(): Promise<ChainBalance> {
    throw new ChainAdapterNotImplementedError("ton", "getBalance");
  },
  async buildTransfer(_request: ChainTransferRequest): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("ton", "buildTransfer");
  },
  async broadcast(_rawTx: string): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("ton", "broadcast");
  },
};
