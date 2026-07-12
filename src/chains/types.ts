export type WalletChainKind = "utxo" | "account" | "ton";

export interface ChainWallet {
  chainId: string;
  address: string;
  publicKeyHex?: string;
  privateKeyWif?: string;
  privateKeyHex?: string;
  derivationPath?: string;
}

export interface ChainBalance {
  native: string;
  tokens?: Record<string, string>;
  raw?: unknown;
}

export interface ChainTransferRequest {
  fromAddress: string;
  toAddress: string;
  amount: string;
  privateKey: string;
  tokenContract?: string;
  raw?: unknown;
}

export interface ChainTransferResult {
  rawTx?: string;
  txid?: string;
  metadata?: Record<string, unknown>;
}

export interface WalletChainAdapter {
  id: string;
  label: string;
  kind: WalletChainKind;
  createWalletFromSeed(mnemonic: string, index?: number): ChainWallet;
  getBalance(address: string): Promise<ChainBalance>;
  buildTransfer(request: ChainTransferRequest): Promise<ChainTransferResult>;
  broadcast(rawTx: string): Promise<ChainTransferResult>;
}

export class ChainAdapterNotImplementedError extends Error {
  constructor(chainId: string, method: string) {
    super(`${chainId} adapter method is not implemented yet: ${method}`);
    this.name = "ChainAdapterNotImplementedError";
  }
}
