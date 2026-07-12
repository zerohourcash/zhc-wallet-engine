import {
  ChainAdapterNotImplementedError,
  type ChainBalance,
  type ChainTransferRequest,
  type ChainTransferResult,
  type ChainWallet,
  type WalletChainAdapter,
} from "../types.js";

export const evmAdapter: WalletChainAdapter = {
  id: "evm",
  label: "EVM",
  kind: "account",
  createWalletFromSeed(): ChainWallet {
    throw new ChainAdapterNotImplementedError("evm", "createWalletFromSeed");
  },
  async getBalance(): Promise<ChainBalance> {
    throw new ChainAdapterNotImplementedError("evm", "getBalance");
  },
  async buildTransfer(_request: ChainTransferRequest): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("evm", "buildTransfer");
  },
  async broadcast(_rawTx: string): Promise<ChainTransferResult> {
    throw new ChainAdapterNotImplementedError("evm", "broadcast");
  },
};
