import {
  ChainAdapterNotImplementedError,
  type ChainBalance,
  type ChainTransferRequest,
  type ChainTransferResult,
  type ChainWallet,
  type WalletChainAdapter,
} from "../types.js";

export const bitcoinAdapter: WalletChainAdapter = {
  id: "bitcoin",
  label: "Bitcoin",
  kind: "utxo",
  createWalletFromSeed(): ChainWallet {
    throw new ChainAdapterNotImplementedError("bitcoin", "createWalletFromSeed");
  },
  async getBalance(): Promise<ChainBalance> {
    throw new ChainAdapterNotImplementedError("bitcoin", "getBalance");
  },
  async buildTransfer(_request: ChainTransferRequest): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("bitcoin", "buildTransfer");
  },
  async broadcast(_rawTx: string): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("bitcoin", "broadcast");
  },
};
